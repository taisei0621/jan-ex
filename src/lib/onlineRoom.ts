import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { TileTypeId } from '@/types/mahjong';
import { ChiOption, SeatIndex, WashizuMatchState } from '@/engine/washizuMatchEngine';

export interface RoomParticipant {
  clientId: string;
  name: string;
  joinedAt: number;
}

export type OnlinePlayerAction =
  | {
      kind: 'discard';
      discardUid: string;
      declareRiichi: boolean;
      autoSort: boolean;
      noCall: boolean;
    }
  | { kind: 'tsumo' }
  | { kind: 'ron' }
  | { kind: 'pon'; autoSort: boolean }
  | { kind: 'daiminkan'; autoSort: boolean }
  | { kind: 'ankan'; typeId: TileTypeId; autoSort: boolean }
  | { kind: 'kakan'; tileUid: string; autoSort: boolean }
  | { kind: 'chi'; option: ChiOption; autoSort: boolean }
  | { kind: 'skip_call'; noCall: boolean }
  | { kind: 'reorder'; fromUid: string; toUid: string }
  | { kind: 'sort_manual' }
  | { kind: 'next_round' }
  | { kind: 'restart' };

export type RoomEvent =
  | { type: 'state_sync'; state: WashizuMatchState; senderId: string }
  | {
      type: 'player_action';
      senderId: string;
      seat: SeatIndex;
      action: OnlinePlayerAction;
    }
  | {
      type: 'lobby_vote_request';
      requesterSeat: SeatIndex;
      requesterName: string;
      senderId: string;
    }
  | {
      type: 'lobby_vote_reply';
      seat: SeatIndex;
      agree: boolean;
      senderId: string;
    }
  | { type: 'lobby_return_agreed'; senderId: string }
  | { type: 'lobby_vote_cancelled'; cancellerName: string; senderId: string };

export interface OnlineRoomConnection {
  mode: 'supabase' | 'local';
  roomKey: string;
  clientId: string;
  sendEvent: (event: RoomEvent) => void;
  leave: () => void;
}

export function normalizeRoomPassphrase(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, '-');
}

export function getOrCreateClientId(): string {
  if (typeof window === 'undefined') {
    return `srv-${Math.random().toString(36).slice(2, 10)}`;
  }
  try {
    const key = 'jan-ex-client-id';
    const existing = window.sessionStorage.getItem(key);
    if (existing) return existing;
    const created = `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    window.sessionStorage.setItem(key, created);
    return created;
  } catch {
    return `p-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function sortParticipants(list: RoomParticipant[]): RoomParticipant[] {
  return [...list]
    .sort((a, b) => (a.joinedAt !== b.joinedAt ? a.joinedAt - b.joinedAt : a.clientId.localeCompare(b.clientId)))
    .slice(0, 4);
}

export function connectOnlineRoom(params: {
  passphrase: string;
  playerName: string;
  onParticipantsChange: (participants: RoomParticipant[]) => void;
  onEvent: (event: RoomEvent) => void;
  onStatusChange?: (status: 'connecting' | 'connected' | 'error') => void;
}): OnlineRoomConnection {
  const roomKey = normalizeRoomPassphrase(params.passphrase) || 'public-room';
  const clientId = getOrCreateClientId();
  const joinedAt = Date.now();
  const me: RoomParticipant = {
    clientId,
    name: params.playerName.trim() || 'プレイヤー',
    joinedAt,
  };

  const supabase = getSupabaseClient();

  if (isSupabaseConfigured && supabase) {
    params.onStatusChange?.('connecting');
    const channel = supabase.channel(`washizu-room:${roomKey}`, {
      config: {
        presence: { key: clientId },
        broadcast: { self: false },
      },
    });

    const syncPresence = () => {
      const state = channel.presenceState<RoomParticipant>();
      const collected: RoomParticipant[] = [];
      for (const entries of Object.values(state)) {
        if (entries && entries.length > 0) {
          collected.push(entries[0]);
        }
      }
      if (!collected.some((p) => p.clientId === clientId)) {
        collected.push(me);
      }
      params.onParticipantsChange(sortParticipants(collected));
    };

    channel
      .on('presence', { event: 'sync' }, syncPresence)
      .on('presence', { event: 'join' }, syncPresence)
      .on('presence', { event: 'leave' }, syncPresence)
      .on('broadcast', { event: 'room_event' }, ({ payload }) => {
        if (payload && typeof payload === 'object') {
          params.onEvent(payload as RoomEvent);
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track(me);
          params.onStatusChange?.('connected');
          syncPresence();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          params.onStatusChange?.('error');
        }
      });

    return {
      mode: 'supabase',
      roomKey,
      clientId,
      sendEvent: (event: RoomEvent) => {
        void channel.send({
          type: 'broadcast',
          event: 'room_event',
          payload: event,
        });
      },
      leave: () => {
        void channel.untrack();
        void supabase.removeChannel(channel);
      },
    };
  }

  // ローカル・オフラインフォールバック（BroadcastChannel + localStorage スタブ）
  const storageKey = `jan-ex-local-presence:${roomKey}`;
  const channelName = `jan-ex-local-room:${roomKey}`;
  const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(channelName) : null;

  const readLocalParticipants = (): Record<string, RoomParticipant & { lastSeen: number }> => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, RoomParticipant & { lastSeen: number }>;
      const now = Date.now();
      const alive: Record<string, RoomParticipant & { lastSeen: number }> = {};
      for (const [k, v] of Object.entries(parsed)) {
        if (now - v.lastSeen < 10000) {
          alive[k] = v;
        }
      }
      return alive;
    } catch {
      return {};
    }
  };

  const publishLocalPresence = () => {
    try {
      const map = readLocalParticipants();
      map[clientId] = { ...me, lastSeen: Date.now() };
      window.localStorage.setItem(storageKey, JSON.stringify(map));
      params.onParticipantsChange(sortParticipants(Object.values(map)));
    } catch {
      params.onParticipantsChange([me]);
    }
  };

  publishLocalPresence();
  params.onStatusChange?.('connected');

  const handleStorage = (e: StorageEvent) => {
    if (e.key === storageKey) {
      const map = readLocalParticipants();
      params.onParticipantsChange(sortParticipants(Object.values(map)));
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }

  if (bc) {
    bc.onmessage = (ev) => {
      const data = ev.data as { kind?: string; event?: RoomEvent } | null;
      if (data?.kind === 'room_event' && data.event && data.event.senderId !== clientId) {
        params.onEvent(data.event);
      } else if (data?.kind === 'presence_ping') {
        const map = readLocalParticipants();
        params.onParticipantsChange(sortParticipants(Object.values(map)));
      }
    };
    bc.postMessage({ kind: 'presence_ping' });
  }

  const heartbeat = window.setInterval(() => {
    publishLocalPresence();
    bc?.postMessage({ kind: 'presence_ping' });
  }, 2000);

  return {
    mode: 'local',
    roomKey,
    clientId,
    sendEvent: (event: RoomEvent) => {
      bc?.postMessage({ kind: 'room_event', event });
    },
    leave: () => {
      window.clearInterval(heartbeat);
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorage);
      }
      try {
        const map = readLocalParticipants();
        delete map[clientId];
        window.localStorage.setItem(storageKey, JSON.stringify(map));
      } catch {
        // ignore
      }
      bc?.postMessage({ kind: 'presence_ping' });
      bc?.close();
    },
  };
}
