import { TileInstance, TileTypeId } from '@/types/mahjong';
import { TILE_NAMES } from '@/engine/tiles';
import {
  SeatIndex,
  WashizuMatchState,
  WashizuPlayerState,
} from '@/engine/washizuMatchEngine';

export interface PaifuSnapshot {
  roundWind?: number;
  kyoku: number;
  honba: number;
  riichiSticks: number;
  dealerSeat: SeatIndex;
  doraIndicator: TileTypeId;
  doraIndicators?: TileInstance[];
  remainingDraws: number;
  currentTurnSeat: SeatIndex;
  currentTsumo: TileInstance | null;
  lastDiscard: { seat: SeatIndex; tile: TileInstance } | null;
  players: [
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState,
    WashizuPlayerState
  ];
}

export interface PaifuStep {
  index: number;
  label: string;
  snapshot: PaifuSnapshot;
}

export interface PaifuRoundRecord {
  id: string;
  title: string; // 例: "東1局 0本場 — あなた ツモ和了"
  createdAt: string;
  steps: PaifuStep[];
}

const PAIFU_STORAGE_KEY = 'jan_ex_washizu_paifu_v1';
const MAX_STORED_ROUNDS = 8;

export function createPaifuSnapshot(state: WashizuMatchState): PaifuSnapshot {
  return {
    roundWind: state.roundWind,
    kyoku: state.kyoku,
    honba: state.honba,
    riichiSticks: state.riichiSticks,
    dealerSeat: state.dealerSeat,
    doraIndicator: state.doraIndicator,
    doraIndicators: [...(state.doraIndicators ?? [])],
    remainingDraws: Math.max(0, state.deadWallEndIndex - state.wallIndex),
    currentTurnSeat: state.currentTurnSeat,
    currentTsumo: state.currentTsumo,
    lastDiscard: state.lastDiscard,
    players: state.players.map((p) => ({
      ...p,
      hand: [...p.hand],
      melds: [...p.melds],
      discards: [...p.discards],
    })) as unknown as [
      WashizuPlayerState,
      WashizuPlayerState,
      WashizuPlayerState,
      WashizuPlayerState
    ],
  };
}

export function describePaifuTransition(
  prev: WashizuMatchState | null,
  next: WashizuMatchState
): string {
  if (
    !prev ||
    prev.roundWind !== next.roundWind ||
    prev.kyoku !== next.kyoku ||
    prev.honba !== next.honba
  ) {
    const windName = next.roundWind === 28 ? '南' : '東';
    return `${windName}${next.kyoku}局 ${next.honba}本場 配牌`;
  }

  if (next.phase === 'round_end' && next.roundResult) {
    if (next.roundResult.type === 'agari' && next.roundResult.agari) {
      const ag = next.roundResult.agari;
      const wName = next.players[ag.winnerSeat].name;
      const typeLabel = ag.loserSeat === null ? 'ツモ和了' : 'ロン和了';
      return `${wName} ${typeLabel}（${ag.scoreResult.rankName}）`;
    }
    return '流局（荒牌平局）';
  }

  for (let s = 0 as SeatIndex; s < 4; s = (s + 1) as SeatIndex) {
    if (next.players[s].melds.length > prev.players[s].melds.length) {
      const m = next.players[s].melds[next.players[s].melds.length - 1];
      const act = m.type === 'pon' ? 'ポン' : m.type === 'chi' ? 'チー' : 'カン';
      return `${next.players[s].name} ${act}（${TILE_NAMES[m.tiles[0].typeId]}）`;
    }
    if (next.players[s].discards.length > prev.players[s].discards.length) {
      const d = next.players[s].discards[next.players[s].discards.length - 1];
      const riichiText = d.isRiichiDeclare ? '【立直】' : '';
      return `${next.players[s].name}${riichiText} 打 ${TILE_NAMES[d.tile.typeId]}`;
    }
  }

  if (next.currentTsumo && next.currentTsumo !== prev.currentTsumo) {
    return `${next.players[next.currentTurnSeat].name} ツモ（${TILE_NAMES[next.currentTsumo.typeId]}）`;
  }

  return `${next.turnCount}手目`;
}

export function loadPaifuRecords(): PaifuRoundRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PAIFU_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePaifuRecord(record: PaifuRoundRecord): PaifuRoundRecord[] {
  const current = loadPaifuRecords().filter((r) => r.id !== record.id);
  const updated = [record, ...current].slice(0, MAX_STORED_ROUNDS);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(PAIFU_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // 容量上限時は古いものを削って再試行
      try {
        localStorage.setItem(
          PAIFU_STORAGE_KEY,
          JSON.stringify(updated.slice(0, 3))
        );
      } catch {
        // ignore
      }
    }
  }
  return updated;
}

export function clearPaifuRecords(): PaifuRoundRecord[] {
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(PAIFU_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return [];
}
