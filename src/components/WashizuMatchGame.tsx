'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import confetti from 'canvas-confetti';
import {
  RotateCcw,
  CheckCircle2,
  Trophy,
  Eye,
  SkipForward,
  Play,
  History,
  BarChart3,
  Maximize2,
  Minimize2,
  Users,
  Volume2,
  VolumeX,
  BookOpen,
} from 'lucide-react';
import { ScoreResult, TileTypeId } from '@/types/mahjong';
import { TILE_NAMES } from '@/engine/tiles';
import { getDoraFromIndicator } from '@/engine/mightyEngine';
import {
  advanceWashizuDraw,
  applyWashizuAgari,
  ChiOption,
  chooseWashizuCpuDiscard,
  evaluateWashizuWin,
  executeCall,
  executeSelfAnkan,
  executeSelfKakan,
  executeWashizuDiscard,
  finishRiipaiPrep,
  getAvailableSelfKans,
  getWashizuPlayerWaits,
  getWashizuSeatWindLabel,
  initWashizuMatch,
  MatchLength,
  Meld,
  proceedWashizuNextRound,
  reorderWashizuHand,
  SeatIndex,
  skipHumanCall,
  sortPlayerHandManually,
  WashizuMatchState,
  WashizuPlayerState,
} from '@/engine/washizuMatchEngine';
import { MahjongTile } from './MahjongTile';
import {
  INITIAL_PLAYER_STATS,
  loadPlayerStats,
  mergeMatchStats,
  savePlayerStats,
  WashizuPlayerStats,
} from '@/lib/playerStats';
import {
  createPaifuSnapshot,
  describePaifuTransition,
  PaifuRoundRecord,
  PaifuStep,
  savePaifuRecord,
} from '@/lib/paifu';
import {
  connectOnlineRoom,
  OnlinePlayerAction,
  OnlineRoomConnection,
  RoomEvent,
  RoomParticipant,
} from '@/lib/onlineRoom';
import { getSupabaseDiagnostics } from '@/lib/supabase';
import { YakuListModal } from './YakuListModal';

interface WashizuMatchGameProps {
  onOpenPaifu?: (recordId?: string) => void;
  onOpenStats?: () => void;
  onBackToTitle?: () => void;
}

function toVisibleOpponentTile(tile: WashizuPlayerState['hand'][number]) {
  return tile.isGlass ? tile : { ...tile, isBack: true };
}

/**
 * 牌を指定角度で回転させて固定枠内に収めるラッパー
 */
const RotatedTile: React.FC<{
  tile: Parameters<typeof MahjongTile>[0]['tile'];
  angle: 0 | 90 | 180 | -90;
  tileSize?: 'xxs' | 'xs';
  isRiichiDeclare?: boolean;
  isLatest?: boolean;
}> = ({ tile, angle, tileSize = 'xs', isRiichiDeclare = false, isLatest = false }) => {
  const effectiveAngle = isRiichiDeclare
    ? angle === 0
      ? 90
      : angle === 180
      ? -90
      : 0
    : angle;

  const isSideways = effectiveAngle === 90 || effectiveAngle === -90;
  const rotClass =
    effectiveAngle === 90
      ? 'rotate-90'
      : effectiveAngle === -90
      ? '-rotate-90'
      : effectiveAngle === 180
      ? 'rotate-180'
      : '';

  const boxClass =
    tileSize === 'xxs'
      ? isSideways
        ? 'w-[25px] h-[18px] sm:w-[34px] sm:h-[24px] md:w-[38px] md:h-[28px] lg:w-[44px] lg:h-[32px]'
        : 'w-[18px] h-[25px] sm:w-[24px] sm:h-[34px] md:w-[28px] md:h-[38px] lg:w-[32px] lg:h-[44px]'
      : isSideways
      ? 'w-7 h-5 sm:w-9 sm:h-7'
      : 'w-5 h-7 sm:w-7 sm:h-9';

  return (
    <div
      className={`flex items-center justify-center shrink-0 ${boxClass} ${
        isLatest ? 'ring-2 ring-amber-400 rounded-[3px]' : ''
      }`}
    >
      <div className={rotClass}>
        <MahjongTile tile={tile} size={tileSize} />
      </div>
    </div>
  );
};

/**
 * 固定サイズの4方向「河（捨て牌）」
 */
const RiverGrid: React.FC<{
  discards: WashizuPlayerState['discards'];
  lastDiscardUid?: string;
  label: string;
  seatPosition: 'bottom' | 'top' | 'left' | 'right';
}> = ({ discards, lastDiscardUid, label, seatPosition }) => {
  // 実戦麻雀と同じ3段構成（1・2段目は6枚、19枚目以降は3段目の後ろに続けて配置し途切れを防止）
  const rows: WashizuPlayerState['discards'][] = [];
  if (discards.length > 0) rows.push(discards.slice(0, 6));
  if (discards.length > 6) rows.push(discards.slice(6, 12));
  if (discards.length > 12) rows.push(discards.slice(12));

  const angle: 0 | 90 | 180 | -90 =
    seatPosition === 'top'
      ? 180
      : seatPosition === 'left'
      ? 90
      : seatPosition === 'right'
      ? -90
      : 0;

  const isVertical = seatPosition === 'left' || seatPosition === 'right';

  if (discards.length === 0) {
    return (
      <div
        className={`bg-black/20 border border-white/10 flex items-center justify-center text-[9px] sm:text-[10px] text-[#f7f5eb]/35 ${
          isVertical
            ? 'h-[124px] sm:h-[174px] md:h-[196px] lg:h-[224px] w-[84px] sm:w-[120px] md:w-[132px] lg:w-[148px]'
            : 'h-[84px] sm:h-[118px] md:h-[130px] lg:h-[146px] w-full'
        }`}
      >
        {label}
      </div>
    );
  }

  if (isVertical) {
    return (
      <div
        className={`bg-black/20 border border-white/10 p-0.5 sm:p-1 min-h-[124px] sm:min-h-[174px] md:min-h-[196px] lg:min-h-[224px] w-[84px] sm:w-[120px] md:w-[132px] lg:w-[148px] flex gap-0.5 overflow-visible ${
          seatPosition === 'left' ? 'flex-row-reverse' : 'flex-row'
        }`}
      >
        {rows.map((col, colIdx) => (
          <div
            key={colIdx}
            className={`flex gap-0.5 ${
              seatPosition === 'left' ? 'flex-col' : 'flex-col-reverse'
            }`}
          >
            {col.map((d, idx) => (
              <RotatedTile
                key={`${d.tile.uid}-${idx}`}
                tile={d.tile}
                angle={angle}
                tileSize="xxs"
                isRiichiDeclare={Boolean(d.isRiichiDeclare)}
                isLatest={lastDiscardUid === d.tile.uid}
              />
            ))}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className={`bg-black/20 border border-white/10 p-0.5 sm:p-1 h-[84px] sm:h-[118px] md:h-[130px] lg:h-[146px] w-full flex gap-0.5 overflow-visible ${
        seatPosition === 'top' ? 'flex-col-reverse' : 'flex-col'
      }`}
    >
      {rows.map((row, rowIdx) => (
        <div
          key={rowIdx}
          className={`flex gap-0.5 ${
            seatPosition === 'top'
              ? 'flex-row-reverse justify-start'
              : 'flex-row justify-start'
          }`}
        >
          {row.map((d, idx) => (
            <RotatedTile
              key={`${d.tile.uid}-${idx}`}
              tile={d.tile}
              angle={angle}
              tileSize="xxs"
              isRiichiDeclare={Boolean(d.isRiichiDeclare)}
              isLatest={lastDiscardUid === d.tile.uid}
            />
          ))}
        </div>
      ))}
    </div>
  );
};

/**
 * 副露（ポン・チー・カン）表示
 */
const MeldStrip: React.FC<{
  melds: Meld[];
  size?: 'xs' | 'sm';
  seatPosition?: 'bottom' | 'top' | 'left' | 'right';
}> = ({ melds, seatPosition = 'bottom' }) => {
  if (melds.length === 0) return null;
  const isTop = seatPosition === 'top';
  const isLeft = seatPosition === 'left';
  const isRight = seatPosition === 'right';
  const isBottom = seatPosition === 'bottom';
  const isVertical = isLeft || isRight;

  const angle: 0 | 90 | 180 | -90 = isTop
    ? 180
    : isLeft
    ? 90
    : isRight
    ? -90
    : 0;

  const orderedMelds = [...melds].reverse();

  return (
    <div
      className={`flex flex-col gap-1 ${
        isTop ? 'items-end' : isBottom ? 'items-start' : 'items-center'
      }`}
    >
      {orderedMelds.map((m, idx) => (
        <div
          key={`${m.calledTileUid}-${idx}`}
          className={`flex items-center gap-0.5 bg-black/30 border border-white/15 p-0.5 ${
            isTop
              ? 'flex-row-reverse'
              : isLeft
              ? 'flex-col'
              : isRight
              ? 'flex-col-reverse'
              : 'flex-row'
          } ${isVertical ? 'w-fit' : ''}`}
        >
          {m.tiles.map((t, tIdx) => {
            const tileToRender =
              m.type === 'ankan' && (tIdx === 0 || tIdx === 3)
                ? { ...t, isBack: true }
                : t;
            return (
              <RotatedTile
                key={t.uid}
                tile={tileToRender}
                angle={angle}
                tileSize="xxs"
                isRiichiDeclare={m.type !== 'ankan' && t.uid === m.calledTileUid}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
};

function applyOnlinePlayerAction(
  prev: WashizuMatchState,
  seat: SeatIndex,
  action: OnlinePlayerAction
): WashizuMatchState {
  switch (action.kind) {
    case 'discard': {
      if (prev.phase !== 'player_action' || prev.currentTurnSeat !== seat) return prev;
      const p = prev.players[seat];
      if (p.isRiichi && prev.currentTsumo && action.discardUid !== prev.currentTsumo.uid) {
        return prev;
      }
      return executeWashizuDiscard(prev, seat, action.discardUid, action.declareRiichi, {
        autoSort: action.autoSort,
        noCallSeats: action.noCall ? [seat] : [],
      });
    }
    case 'tsumo': {
      if (prev.phase !== 'player_action' || prev.currentTurnSeat !== seat || !prev.currentTsumo) {
        return prev;
      }
      const score = evaluateWashizuWin(prev, seat, prev.currentTsumo, true);
      if (!score) return prev;
      return applyWashizuAgari(prev, seat, null, prev.currentTsumo, score);
    }
    case 'ron': {
      if (
        prev.phase !== 'call_prompt' ||
        (prev.callPromptSeat ?? 0) !== seat ||
        !prev.humanCalls?.canRon ||
        !prev.lastDiscard
      ) {
        return prev;
      }
      return applyWashizuAgari(
        prev,
        seat,
        prev.lastDiscard.seat,
        prev.lastDiscard.tile,
        prev.humanCalls.canRon
      );
    }
    case 'pon': {
      if (prev.phase !== 'call_prompt' || (prev.callPromptSeat ?? 0) !== seat || !prev.humanCalls?.canPon) {
        return prev;
      }
      return executeCall(prev, seat, 'pon', undefined, action.autoSort);
    }
    case 'daiminkan': {
      if (
        prev.phase !== 'call_prompt' ||
        (prev.callPromptSeat ?? 0) !== seat ||
        !prev.humanCalls?.canDaiminkan
      ) {
        return prev;
      }
      return executeCall(prev, seat, 'daiminkan', undefined, action.autoSort);
    }
    case 'ankan': {
      if (prev.phase !== 'player_action' || prev.currentTurnSeat !== seat) {
        return prev;
      }
      return executeSelfAnkan(prev, seat, action.typeId, action.autoSort);
    }
    case 'kakan': {
      if (prev.phase !== 'player_action' || prev.currentTurnSeat !== seat) {
        return prev;
      }
      return executeSelfKakan(prev, seat, action.tileUid, action.autoSort);
    }
    case 'chi': {
      if (prev.phase !== 'call_prompt' || (prev.callPromptSeat ?? 0) !== seat) {
        return prev;
      }
      return executeCall(prev, seat, 'chi', action.option, action.autoSort);
    }
    case 'skip_call': {
      if (prev.phase !== 'call_prompt' || (prev.callPromptSeat ?? 0) !== seat) {
        return prev;
      }
      return skipHumanCall(prev, action.noCall ? [seat] : []);
    }
    case 'reorder': {
      return reorderWashizuHand(prev, seat, action.fromUid, action.toUid);
    }
    case 'sort_manual': {
      return sortPlayerHandManually(prev, seat);
    }
    case 'next_round': {
      return proceedWashizuNextRound(prev);
    }
    case 'restart': {
      const humanSeats = prev.players.filter((p) => p.isHuman).map((p) => p.seat);
      const playerNames: Partial<Record<SeatIndex, string>> = {};
      prev.players.forEach((p) => {
        playerNames[p.seat] = p.name;
      });
      return initWashizuMatch(prev.seed, {
        humanSeats,
        playerNames,
        matchLength: prev.matchLength ?? 'tonpuu',
      });
    }
    default:
      return prev;
  }
}

export const WashizuMatchGame: React.FC<WashizuMatchGameProps> = ({
  onOpenPaifu,
  onOpenStats,
  onBackToTitle,
}) => {
  const [match, setMatch] = useState<WashizuMatchState | null>(null);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [riichiArmed, setRiichiArmed] = useState(false);
  const [oneClickDiscard, setOneClickDiscard] = useState(true);
  const [autoSort, setAutoSort] = useState(true);
  const [noCall, setNoCall] = useState(false);
  const [cpuDelayMs, setCpuDelayMs] = useState<1100 | 550>(1100);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [yakuListOpen, setYakuListOpen] = useState(false);
  const [matchLength, setMatchLength] = useState<MatchLength>('tonpuu');
  const [chiPickerOpen, setChiPickerOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [lastSavedPaifuId, setLastSavedPaifuId] = useState<string | null>(null);
  const [draggingUid, setDraggingUid] = useState<string | null>(null);
  const [dragOverUid, setDragOverUid] = useState<string | null>(null);
  const [reorderTapMode, setReorderTapMode] = useState(false);
  const [moveSourceUid, setMoveSourceUid] = useState<string | null>(null);
  const [onlinePassphrase, setOnlinePassphrase] = useState('');
  const [onlineNickname, setOnlineNickname] = useState('プレイヤー');
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomConnection | null>(null);
  const [onlineStatus, setOnlineStatus] = useState<'idle' | 'connecting' | 'connected' | 'error'>('idle');
  const [participants, setParticipants] = useState<RoomParticipant[]>([]);
  const [riipaiSecondsLeft, setRiipaiSecondsLeft] = useState(5);
  const [turnSecondsLeft, setTurnSecondsLeft] = useState(20);
  const [lobbyVote, setLobbyVote] = useState<{
    requesterSeat: SeatIndex;
    requesterName: string;
    agreedSeats: SeatIndex[];
  } | null>(null);
  const [lobbyVoteNotice, setLobbyVoteNotice] = useState<string | null>(null);
  const [callBanner, setCallBanner] = useState<{
    playerName: string;
    actionLabel: string;
    tileName?: string;
    kind: 'riichi' | 'pon' | 'chi' | 'kan';
  } | null>(null);

  const tableWrapperRef = useRef<HTMLDivElement | null>(null);
  const lastRecordedRoundRef = useRef<string | null>(null);
  const lastRecordedMatchRef = useRef<string | null>(null);
  const sessionStatsRef = useRef<WashizuPlayerStats>({
    ...INITIAL_PLAYER_STATS,
    placements: [0, 0, 0, 0],
  });
  const lastSavedPaifuKeyRef = useRef<string | null>(null);
  const currentRoundStepsRef = useRef<PaifuStep[]>([]);
  const prevMatchRef = useRef<WashizuMatchState | null>(null);
  const onlineRoomRef = useRef<OnlineRoomConnection | null>(null);
  const matchRef = useRef<WashizuMatchState | null>(null);
  const discardAudioRef = useRef<HTMLAudioElement | null>(null);
  const lastSoundDiscardUidRef = useRef<string | null>(null);
  useEffect(() => {
    matchRef.current = match;
  }, [match]);

  useEffect(() => {
    if (typeof Audio === 'undefined') return;
    const audio = new Audio('/dahaion.mp3');
    audio.preload = 'auto';
    audio.volume = 0.85;
    discardAudioRef.current = audio;
    return () => {
      discardAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    const uid = match?.lastDiscard?.tile.uid ?? null;
    if (!uid) {
      if (!match) lastSoundDiscardUidRef.current = null;
      return;
    }
    if (lastSoundDiscardUidRef.current === uid) return;
    lastSoundDiscardUidRef.current = uid;
    if (!soundEnabled || !discardAudioRef.current) return;
    try {
      discardAudioRef.current.currentTime = 0;
      void discardAudioRef.current.play().catch(() => {
        // ブラウザの自動再生制限時は無視
      });
    } catch {
      // ignore audio error
    }
  }, [match, soundEnabled]);

  const mySeat: SeatIndex = useMemo(() => {
    if (!onlineRoom) return 0;
    const idx = participants.findIndex((p) => p.clientId === onlineRoom.clientId);
    return (idx >= 0 && idx < 4 ? idx : 0) as SeatIndex;
  }, [onlineRoom, participants]);

  const isOnlineHost = Boolean(
    onlineRoom && participants.length > 0 && participants[0].clientId === onlineRoom.clientId
  );
  const isOnlineHostRef = useRef(isOnlineHost);
  useEffect(() => {
    isOnlineHostRef.current = isOnlineHost;
  }, [isOnlineHost]);

  useEffect(() => {
    onlineRoomRef.current = onlineRoom;
  }, [onlineRoom]);

  useEffect(() => {
    return () => {
      onlineRoomRef.current?.leave();
    };
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      setOneClickDiscard(false);
    }
  }, []);

  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    if (!isFullscreen) {
      setIsFullscreen(true);
      try {
        await tableWrapperRef.current?.requestFullscreen?.();
      } catch {
        // fallback to CSS fixed inset-0
      }
    } else {
      setIsFullscreen(false);
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen();
        }
      } catch {
        // ignore
      }
    }
  }, [isFullscreen]);

  // 立直・鳴き通知バナー ＋ 牌譜自動記録
  useEffect(() => {
    const prev = prevMatchRef.current;
    prevMatchRef.current = match;
    if (!match) {
      currentRoundStepsRef.current = [];
      return;
    }

    const isNewRound =
      !prev ||
      prev.roundWind !== match.roundWind ||
      prev.kyoku !== match.kyoku ||
      prev.honba !== match.honba;
    if (isNewRound) {
      currentRoundStepsRef.current = [
        {
          index: 0,
          label: describePaifuTransition(null, match),
          snapshot: createPaifuSnapshot(match),
        },
      ];
    } else if (match.phase !== 'match_end') {
      currentRoundStepsRef.current.push({
        index: currentRoundStepsRef.current.length,
        label: describePaifuTransition(prev, match),
        snapshot: createPaifuSnapshot(match),
      });
    }

    if (match.phase === 'round_end' && match.roundResult) {
      const paifuKey = `${match.roundWind}-${match.kyoku}-${match.honba}-${match.turnCount}-${match.roundResult.type}`;
      if (lastSavedPaifuKeyRef.current !== paifuKey) {
        lastSavedPaifuKeyRef.current = paifuKey;
        const endLabel = describePaifuTransition(prev, match);
        const windName = match.roundWind === 28 ? '南' : '東';
        const rec: PaifuRoundRecord = {
          id: `paifu-${Date.now()}-${match.roundWind}-${match.kyoku}-${match.honba}`,
          title: `${windName}${match.kyoku}局 ${match.honba}本場 — ${endLabel}`,
          createdAt: new Date().toISOString(),
          steps: [...currentRoundStepsRef.current],
        };
        savePaifuRecord(rec);
        setLastSavedPaifuId(rec.id);
      }
    }

    if (
      !prev ||
      prev.roundWind !== match.roundWind ||
      prev.kyoku !== match.kyoku ||
      prev.honba !== match.honba
    ) {
      setCallBanner(null);
      return;
    }

    for (let s = 0 as SeatIndex; s < 4; s = (s + 1) as SeatIndex) {
      if (!prev.players[s].isRiichi && match.players[s].isRiichi) {
        setCallBanner({
          playerName: match.players[s].name,
          actionLabel: '立直',
          kind: 'riichi',
        });
        return;
      }
      if (match.players[s].melds.length > prev.players[s].melds.length) {
        const latest = match.players[s].melds[match.players[s].melds.length - 1];
        const actionLabel =
          latest.type === 'pon'
            ? 'ポン'
            : latest.type === 'chi'
            ? 'チー'
            : 'カン';
        setCallBanner({
          playerName: match.players[s].name,
          actionLabel,
          tileName: TILE_NAMES[latest.tiles[0].typeId],
          kind:
            latest.type === 'daiminkan' ||
            latest.type === 'ankan' ||
            latest.type === 'kakan'
              ? 'kan'
              : latest.type,
        });
        return;
      }
    }
  }, [match]);

  useEffect(() => {
    if (!callBanner) return;
    const t = setTimeout(() => setCallBanner(null), 1800);
    return () => clearTimeout(t);
  }, [callBanner]);

  // オンラインホストは状態変化時に全ゲストへ state_sync を配信
  useEffect(() => {
    if (!onlineRoom || !isOnlineHost || !match) return;
    onlineRoom.sendEvent({
      type: 'state_sync',
      state: match,
      senderId: onlineRoom.clientId,
    });
  }, [onlineRoom, isOnlineHost, match]);

  const activeDoraIndicators = useMemo(
    () =>
      match
        ? match.doraIndicators?.length
          ? match.doraIndicators
          : [{ uid: 'd0', typeId: match.doraIndicator }]
        : [],
    [match]
  );

  const doraTileIds = useMemo(
    () => new Set(activeDoraIndicators.map((ind) => getDoraFromIndicator(ind.typeId))),
    [activeDoraIndicators]
  );

  const doraTileId = useMemo(
    () => (match ? getDoraFromIndicator(match.doraIndicator) : 0),
    [match]
  );

  // CPU 自動進行（ソロ時は常時、オンライン時はホストのみ実行）
  useEffect(() => {
    if (!match || match.phase !== 'cpu_thinking') return;
    if (onlineRoom && !isOnlineHost) return;
    if (match.players[match.currentTurnSeat].isHuman) return;

    const timer = setTimeout(() => {
      setMatch((prev) => {
        if (!prev || prev.phase !== 'cpu_thinking') return prev;
        const curSeat = prev.currentTurnSeat;
        if (prev.players[curSeat].isHuman) return prev;

        if (prev.currentTsumo) {
          const tsumoWin = evaluateWashizuWin(
            prev,
            curSeat,
            prev.currentTsumo,
            true
          );
          if (tsumoWin) {
            return applyWashizuAgari(prev, curSeat, null, prev.currentTsumo, tsumoWin);
          }
        }

        const { discardUid, shouldRiichi } = chooseWashizuCpuDiscard(prev, curSeat);
        return executeWashizuDiscard(prev, curSeat, discardUid, shouldRiichi, {
          noCallSeats: !onlineRoom && noCall ? [0] : [],
        });
      });
    }, cpuDelayMs);

    return () => clearTimeout(timer);
  }, [match, cpuDelayMs, noCall, onlineRoom, isOnlineHost]);

  // 戦績記録（各局はメモリに蓄積し、東風戦・東南戦それぞれの終局時に一括反映）
  useEffect(() => {
    if (!match) {
      sessionStatsRef.current = {
        ...INITIAL_PLAYER_STATS,
        placements: [0, 0, 0, 0],
      };
      lastRecordedRoundRef.current = null;
      lastRecordedMatchRef.current = null;
      return;
    }

    if (match.phase === 'round_end' && match.roundResult) {
      const roundKey = `${match.roundWind}-${match.kyoku}-${match.honba}-${match.turnCount}-${match.roundResult.type}`;
      if (lastRecordedRoundRef.current !== roundKey) {
        lastRecordedRoundRef.current = roundKey;
        const human = match.players[mySeat];
        const rr = match.roundResult;
        const cur = sessionStatsRef.current;
        const next: WashizuPlayerStats = {
          ...cur,
          roundsPlayed: cur.roundsPlayed + 1,
          riichiRounds: cur.riichiRounds + (human.isRiichi ? 1 : 0),
          meldRounds: cur.meldRounds + (human.melds.length > 0 ? 1 : 0),
        };
        if (rr.type === 'agari' && rr.agari) {
          if (rr.agari.winnerSeat === mySeat) {
            next.wins += 1;
            if (rr.agari.loserSeat === null) next.tsumoWins += 1;
            else next.ronWins += 1;
            next.totalWinPoints += rr.agari.scoreResult.points;
            next.bestRoundPoints = Math.max(
              next.bestRoundPoints,
              rr.agari.scoreResult.points
            );
            if (rr.agari.scoreResult.yaku.some((y) => y.isYakuman)) {
              next.yakumanCount += 1;
            }
          } else if (rr.agari.loserSeat === mySeat) {
            next.dealIns += 1;
          }
        }
        sessionStatsRef.current = next;
      }
    }

    if (match.phase === 'match_end') {
      const matchKey = `end-${match.roundWind}-${match.kyoku}-${match.turnCount}-${match.players[mySeat].score}`;
      if (lastRecordedMatchRef.current !== matchKey) {
        lastRecordedMatchRef.current = matchKey;
        const sorted = [...match.players].sort((a, b) => b.score - a.score);
        const rankIdx = sorted.findIndex((p) => p.seat === mySeat);
        if (rankIdx >= 0 && rankIdx < 4) {
          const mode = match.matchLength ?? 'tonpuu';
          const base = loadPlayerStats(mode);
          const merged = mergeMatchStats(base, sessionStatsRef.current, rankIdx);
          savePlayerStats(merged, mode);
        }
      }
    }
  }, [match, mySeat]);

  const dispatchPlayerAction = useCallback(
    (action: OnlinePlayerAction) => {
      if (onlineRoom && !isOnlineHost) {
        onlineRoom.sendEvent({
          type: 'player_action',
          senderId: onlineRoom.clientId,
          seat: mySeat,
          action,
        });
        return;
      }
      setMatch((prev) => (prev ? applyOnlinePlayerAction(prev, mySeat, action) : prev));
    },
    [onlineRoom, isOnlineHost, mySeat]
  );

  // 自分のツモ和了判定
  const humanTsumoWin: ScoreResult | null = useMemo(() => {
    if (
      !match ||
      match.phase !== 'player_action' ||
      match.currentTurnSeat !== mySeat ||
      !match.currentTsumo
    ) {
      return null;
    }
    return evaluateWashizuWin(match, mySeat, match.currentTsumo, true);
  }, [match, mySeat]);

  // 立直中は上がり牌以外を自動でツモ切り
  useEffect(() => {
    if (
      !match ||
      match.phase !== 'player_action' ||
      match.currentTurnSeat !== mySeat ||
      !match.players[mySeat].isRiichi ||
      !match.currentTsumo ||
      humanTsumoWin
    ) {
      return;
    }

    const tsumoUid = match.currentTsumo.uid;
    const timer = setTimeout(() => {
      dispatchPlayerAction({
        kind: 'discard',
        discardUid: tsumoUid,
        declareRiichi: false,
        autoSort,
        noCall,
      });
    }, 420);

    return () => clearTimeout(timer);
  }, [match, mySeat, humanTsumoWin, autoSort, noCall, dispatchPlayerAction]);

  // オンライン対人戦時、自分の「鳴きなし」がONなら鳴き確認（ロン除く）を自動スルー
  useEffect(() => {
    if (
      !match ||
      match.phase !== 'call_prompt' ||
      (match.callPromptSeat ?? 0) !== mySeat ||
      !noCall ||
      match.humanCalls?.canRon
    ) {
      return;
    }
    dispatchPlayerAction({ kind: 'skip_call', noCall: true });
  }, [match, mySeat, noCall, dispatchPlayerAction]);

  // 局開始時の理牌タイム（5秒）
  useEffect(() => {
    if (!match || match.phase !== 'riipai_prep') return;
    setRiipaiSecondsLeft(5);

    const interval = setInterval(() => {
      setRiipaiSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);

    let finishTimer: ReturnType<typeof setTimeout> | null = null;
    if (!onlineRoom || isOnlineHost) {
      finishTimer = setTimeout(() => {
        setMatch((prev) => (prev ? finishRiipaiPrep(prev) : prev));
      }, 5000);
    }

    return () => {
      clearInterval(interval);
      if (finishTimer) clearTimeout(finishTimer);
    };
  }, [match?.phase, match?.kyoku, match?.honba, onlineRoom, isOnlineHost]);

  // 合言葉対人戦の毎番持ち時間（20秒カウントダウン＋時間切れ自動処理）
  const turnKey = match
    ? `${match.kyoku}-${match.honba}-${match.turnCount}-${match.phase}-${match.currentTurnSeat}-${match.callPromptSeat ?? 0}`
    : '';

  useEffect(() => {
    if (
      !onlineRoom ||
      !match ||
      (match.phase !== 'player_action' && match.phase !== 'call_prompt')
    ) {
      return;
    }

    setTurnSecondsLeft(20);
    const interval = setInterval(() => {
      setTurnSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);

    const isMyTurn = match.phase === 'player_action' && match.currentTurnSeat === mySeat;
    const isMyCall =
      match.phase === 'call_prompt' && (match.callPromptSeat ?? 0) === mySeat;

    let myTimeout: ReturnType<typeof setTimeout> | null = null;
    if (isMyTurn) {
      myTimeout = setTimeout(() => {
        const me = match.players[mySeat];
        const fallbackUid =
          match.currentTsumo?.uid ?? me.hand[me.hand.length - 1]?.uid;
        if (fallbackUid) {
          dispatchPlayerAction({
            kind: 'discard',
            discardUid: fallbackUid,
            declareRiichi: false,
            autoSort,
            noCall,
          });
          setSelectedUid(null);
          setRiichiArmed(false);
        }
      }, 20000);
    } else if (isMyCall) {
      myTimeout = setTimeout(() => {
        setChiPickerOpen(false);
        dispatchPlayerAction({ kind: 'skip_call', noCall });
      }, 20000);
    }

    // ホスト側フェイルセーフ（他プレイヤーが22秒応答なしの場合に自動進行）
    let hostFailsafe: ReturnType<typeof setTimeout> | null = null;
    if (isOnlineHost && !isMyTurn && !isMyCall) {
      hostFailsafe = setTimeout(() => {
        setMatch((prev) => {
          if (!prev) return prev;
          if (prev.phase === 'player_action' && prev.currentTurnSeat !== mySeat) {
            const p = prev.players[prev.currentTurnSeat];
            const uid = prev.currentTsumo?.uid ?? p.hand[p.hand.length - 1]?.uid;
            if (!uid) return prev;
            return executeWashizuDiscard(prev, prev.currentTurnSeat, uid, false, {
              autoSort: true,
            });
          }
          if (
            prev.phase === 'call_prompt' &&
            (prev.callPromptSeat ?? 0) !== mySeat
          ) {
            return skipHumanCall(prev);
          }
          return prev;
        });
      }, 22000);
    }

    return () => {
      clearInterval(interval);
      if (myTimeout) clearTimeout(myTimeout);
      if (hostFailsafe) clearTimeout(hostFailsafe);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turnKey, onlineRoom, isOnlineHost, mySeat]);

  useEffect(() => {
    if (!lobbyVoteNotice) return;
    const t = setTimeout(() => setLobbyVoteNotice(null), 3000);
    return () => clearTimeout(t);
  }, [lobbyVoteNotice]);

  // 待ち牌プレビュー
  const waitPreview: { label: string; waits: TileTypeId[] } = useMemo(() => {
    if (!match) return { label: '待ち', waits: [] };
    const human = match.players[mySeat];

    if (
      match.phase === 'player_action' &&
      match.currentTurnSeat === mySeat &&
      selectedUid
    ) {
      const allTiles = match.currentTsumo
        ? [...human.hand, match.currentTsumo]
        : [...human.hand];
      const rem = allTiles.filter((t) => t.uid !== selectedUid);
      const picked = allTiles.find((t) => t.uid === selectedUid);
      if (picked && rem.length === 13 - human.melds.length * 3) {
        return {
          label: `${TILE_NAMES[picked.typeId]}切り待ち`,
          waits: getWashizuPlayerWaits(rem, human.melds.length),
        };
      }
    }

    return {
      label: '待ち',
      waits: getWashizuPlayerWaits(human.hand, human.melds.length),
    };
  }, [match, mySeat, selectedUid]);

  const canDeclareRiichiNow = useMemo(() => {
    if (
      !match ||
      match.phase !== 'player_action' ||
      match.currentTurnSeat !== mySeat ||
      !match.currentTsumo
    ) {
      return false;
    }
    const human = match.players[mySeat];
    if (
      !human.melds.every((m) => m.type === 'ankan') ||
      human.isRiichi ||
      human.score < 1000
    ) {
      return false;
    }
    const all14 = [...human.hand, match.currentTsumo];
    return all14.some((c) => {
      const rem13 = all14.filter((t) => t.uid !== c.uid);
      return getWashizuPlayerWaits(rem13, human.melds.length).length > 0;
    });
  }, [match, mySeat]);

  const availableSelfKans = useMemo(
    () =>
      match
        ? getAvailableSelfKans(match, mySeat)
        : { ankanTypeIds: [], kakanTiles: [] },
    [match, mySeat]
  );

  const handleJoinOnlineRoom = useCallback(() => {
    const pass = onlinePassphrase.trim();
    if (!pass) return;
    onlineRoomRef.current?.leave();
    setMatch(null);
    setLobbyVote(null);
    setParticipants([]);
    const conn = connectOnlineRoom({
      passphrase: pass,
      playerName: onlineNickname.trim() || 'プレイヤー',
      onParticipantsChange: (list) => setParticipants(list),
      onStatusChange: (st) => setOnlineStatus(st),
      onEvent: (ev: RoomEvent) => {
        if (ev.type === 'state_sync') {
          if (!isOnlineHostRef.current) {
            setMatch(ev.state);
          }
        } else if (ev.type === 'player_action') {
          if (isOnlineHostRef.current) {
            setMatch((prev) =>
              prev ? applyOnlinePlayerAction(prev, ev.seat, ev.action) : prev
            );
          }
        } else if (ev.type === 'lobby_vote_request') {
          setLobbyVote({
            requesterSeat: ev.requesterSeat,
            requesterName: ev.requesterName,
            agreedSeats: [ev.requesterSeat],
          });
        } else if (ev.type === 'lobby_vote_reply') {
          if (!ev.agree) {
            setLobbyVote(null);
            const playerName =
              matchRef.current?.players[ev.seat]?.name ?? `席${ev.seat + 1}`;
            setLobbyVoteNotice(`${playerName}さんが反対したため対局を続行します`);
            return;
          }
          setLobbyVote((prev) => {
            if (!prev) return null;
            const nextAgreed = prev.agreedSeats.includes(ev.seat)
              ? prev.agreedSeats
              : [...prev.agreedSeats, ev.seat];
            const totalHumans =
              matchRef.current?.players.filter((p) => p.isHuman).length ?? 1;
            if (nextAgreed.length >= totalHumans) {
              onlineRoomRef.current?.sendEvent({
                type: 'lobby_return_agreed',
                senderId: onlineRoomRef.current.clientId,
              });
              setMatch(null);
              return null;
            }
            return { ...prev, agreedSeats: nextAgreed };
          });
        } else if (ev.type === 'lobby_return_agreed') {
          setLobbyVote(null);
          setMatch(null);
        } else if (ev.type === 'lobby_vote_cancelled') {
          setLobbyVote(null);
          setLobbyVoteNotice(`${ev.cancellerName}さんが反対したため対局を続行します`);
        }
      },
    });
    setOnlineRoom(conn);
  }, [onlinePassphrase, onlineNickname]);

  const handleLeaveOnlineRoom = useCallback(() => {
    onlineRoomRef.current?.leave();
    setOnlineRoom(null);
    setParticipants([]);
    setOnlineStatus('idle');
    setLobbyVote(null);
    setMatch(null);
  }, []);

  const handleStartOnlineMatch = useCallback(() => {
    if (!onlineRoom || !isOnlineHost) return;
    const humanSeats: SeatIndex[] = [];
    const playerNames: Partial<Record<SeatIndex, string>> = {};
    participants.slice(0, 4).forEach((p, idx) => {
      const s = idx as SeatIndex;
      humanSeats.push(s);
      playerNames[s] = p.name;
    });
    const initial = initWashizuMatch(undefined, {
      humanSeats,
      playerNames,
      withRiipaiPrep: true,
      matchLength,
    });
    sessionStatsRef.current = {
      ...INITIAL_PLAYER_STATS,
      placements: [0, 0, 0, 0],
    };
    lastRecordedRoundRef.current = null;
    lastRecordedMatchRef.current = null;
    setMatch(initial);
    setLobbyVote(null);
    setSelectedUid(null);
    setRiichiArmed(false);
    setChiPickerOpen(false);
    setLastSavedPaifuId(null);
  }, [onlineRoom, isOnlineHost, participants, matchLength]);

  const handleRequestLobbyReturn = useCallback(() => {
    if (!match) return;
    if (!onlineRoom || match.phase === 'match_end') {
      setLobbyVote(null);
      setMatch(null);
      return;
    }
    const humanCount = match.players.filter((p) => p.isHuman).length;
    if (humanCount <= 1) {
      setLobbyVote(null);
      setMatch(null);
      return;
    }
    const myName = match.players[mySeat].name;
    setLobbyVote({
      requesterSeat: mySeat,
      requesterName: myName,
      agreedSeats: [mySeat],
    });
    onlineRoom.sendEvent({
      type: 'lobby_vote_request',
      requesterSeat: mySeat,
      requesterName: myName,
      senderId: onlineRoom.clientId,
    });
  }, [match, onlineRoom, mySeat]);

  const handleReplyLobbyVote = useCallback(
    (agree: boolean) => {
      if (!onlineRoom || !match || !lobbyVote) return;
      if (!agree) {
        const myName = match.players[mySeat].name;
        onlineRoom.sendEvent({
          type: 'lobby_vote_cancelled',
          cancellerName: myName,
          senderId: onlineRoom.clientId,
        });
        setLobbyVote(null);
        setLobbyVoteNotice('ロビーへ戻る提案を却下しました');
        return;
      }
      const nextAgreed = lobbyVote.agreedSeats.includes(mySeat)
        ? lobbyVote.agreedSeats
        : [...lobbyVote.agreedSeats, mySeat];
      const totalHumans = match.players.filter((p) => p.isHuman).length;
      if (nextAgreed.length >= totalHumans) {
        onlineRoom.sendEvent({
          type: 'lobby_return_agreed',
          senderId: onlineRoom.clientId,
        });
        setLobbyVote(null);
        setMatch(null);
      } else {
        setLobbyVote({ ...lobbyVote, agreedSeats: nextAgreed });
        onlineRoom.sendEvent({
          type: 'lobby_vote_reply',
          seat: mySeat,
          agree: true,
          senderId: onlineRoom.clientId,
        });
      }
    },
    [onlineRoom, match, lobbyVote, mySeat]
  );

  const handleStartMatch = useCallback(
    (seed?: string) => {
      if (onlineRoomRef.current) {
        onlineRoomRef.current.leave();
        setOnlineRoom(null);
        setParticipants([]);
        setOnlineStatus('idle');
      }
      sessionStatsRef.current = {
        ...INITIAL_PLAYER_STATS,
        placements: [0, 0, 0, 0],
      };
      lastRecordedRoundRef.current = null;
      lastRecordedMatchRef.current = null;
      setMatch(initWashizuMatch(seed, { matchLength }));
      setSelectedUid(null);
      setRiichiArmed(false);
      setChiPickerOpen(false);
      setLastSavedPaifuId(null);
    },
    [matchLength]
  );

  const handleRestartMatch = useCallback(() => {
    if (onlineRoom) {
      sessionStatsRef.current = {
        ...INITIAL_PLAYER_STATS,
        placements: [0, 0, 0, 0],
      };
      lastRecordedRoundRef.current = null;
      lastRecordedMatchRef.current = null;
      dispatchPlayerAction({ kind: 'restart' });
      setSelectedUid(null);
      setRiichiArmed(false);
      setChiPickerOpen(false);
      return;
    }
    handleStartMatch(match?.seed);
  }, [onlineRoom, dispatchPlayerAction, handleStartMatch, match?.seed]);

  const handleDiscardTile = (uid: string) => {
    if (!match || match.phase !== 'player_action' || match.currentTurnSeat !== mySeat) return;
    const human = match.players[mySeat];
    if (human.isRiichi && match.currentTsumo && uid !== match.currentTsumo.uid) return;

    dispatchPlayerAction({
      kind: 'discard',
      discardUid: uid,
      declareRiichi: riichiArmed,
      autoSort,
      noCall,
    });
    setSelectedUid(null);
    setRiichiArmed(false);
  };

  const handleTileClick = (uid: string) => {
    if (!match) return;
    const human = match.players[mySeat];

    // スマホ・タップでの手動理牌移動モード
    if (!autoSort && reorderTapMode && !human.isRiichi) {
      if (!moveSourceUid) {
        setMoveSourceUid(uid);
      } else {
        if (moveSourceUid !== uid) {
          dispatchPlayerAction({ kind: 'reorder', fromUid: moveSourceUid, toUid: uid });
        }
        setMoveSourceUid(null);
      }
      return;
    }

    if (match.phase !== 'player_action' || match.currentTurnSeat !== mySeat) return;
    if (human.isRiichi) return;

    if (oneClickDiscard && !riichiArmed) {
      handleDiscardTile(uid);
      return;
    }
    if (selectedUid === uid) {
      handleDiscardTile(uid);
    } else {
      setSelectedUid(uid);
    }
  };

  const handleTileDragStart = (uid: string) => {
    if (autoSort || !match || match.players[mySeat].isRiichi) return;
    setDraggingUid(uid);
  };

  const handleTileDragOver = (e: React.DragEvent, uid: string) => {
    if (autoSort || !draggingUid) return;
    e.preventDefault();
    if (dragOverUid !== uid) {
      setDragOverUid(uid);
    }
  };

  const handleTileDrop = (e: React.DragEvent, targetUid: string) => {
    e.preventDefault();
    if (!autoSort && draggingUid && draggingUid !== targetUid) {
      dispatchPlayerAction({
        kind: 'reorder',
        fromUid: draggingUid,
        toUid: targetUid,
      });
    }
    setDraggingUid(null);
    setDragOverUid(null);
  };

  const handleTileDragEnd = () => {
    setDraggingUid(null);
    setDragOverUid(null);
  };

  const handleHumanTsumo = () => {
    if (!match || !humanTsumoWin || !match.currentTsumo) return;
    confetti({ particleCount: 80, spread: 65, origin: { y: 0.6 } });
    dispatchPlayerAction({ kind: 'tsumo' });
  };

  const handleHumanRon = () => {
    if (
      !match ||
      match.phase !== 'call_prompt' ||
      (match.callPromptSeat ?? 0) !== mySeat ||
      !match.humanCalls?.canRon ||
      !match.lastDiscard
    ) {
      return;
    }
    confetti({ particleCount: 80, spread: 65, origin: { y: 0.6 } });
    setChiPickerOpen(false);
    dispatchPlayerAction({ kind: 'ron' });
  };

  const handleHumanPon = () => {
    if (
      !match ||
      match.phase !== 'call_prompt' ||
      (match.callPromptSeat ?? 0) !== mySeat ||
      !match.humanCalls?.canPon
    ) {
      return;
    }
    setChiPickerOpen(false);
    dispatchPlayerAction({ kind: 'pon', autoSort });
  };

  const handleHumanKan = () => {
    if (
      !match ||
      match.phase !== 'call_prompt' ||
      (match.callPromptSeat ?? 0) !== mySeat ||
      !match.humanCalls?.canDaiminkan
    ) {
      return;
    }
    setChiPickerOpen(false);
    dispatchPlayerAction({ kind: 'daiminkan', autoSort });
  };

  const handleHumanChi = (opt: ChiOption) => {
    if (
      !match ||
      match.phase !== 'call_prompt' ||
      (match.callPromptSeat ?? 0) !== mySeat
    ) {
      return;
    }
    setChiPickerOpen(false);
    dispatchPlayerAction({ kind: 'chi', option: opt, autoSort });
  };

  const handleSkipCall = () => {
    if (
      !match ||
      match.phase !== 'call_prompt' ||
      (match.callPromptSeat ?? 0) !== mySeat ||
      !match.lastDiscard
    ) {
      return;
    }
    setChiPickerOpen(false);
    dispatchPlayerAction({ kind: 'skip_call', noCall });
  };

  const handleNextRound = () => {
    if (!match) return;
    setSelectedUid(null);
    setRiichiArmed(false);
    setChiPickerOpen(false);
    dispatchPlayerAction({ kind: 'next_round' });
  };

  // === ロビー画面（対局開始前：戦績・牌譜・コントロールバーと統一されたシンプル白＋深緑テイスト） ===
  if (!match) {
    return (
      <div className="h-full overflow-y-auto p-3 sm:p-6 bg-[#edf1ee] text-slate-800">
        <div className="w-full max-w-5xl mx-auto bg-white border border-stone-300 rounded-lg p-4 sm:p-6 shadow-sm space-y-5">
          {/* 上部メニューバー */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-200">
            {onBackToTitle ? (
              <button
                type="button"
                onClick={onBackToTitle}
                className="px-3 py-1.5 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-xs font-bold text-stone-700 transition"
              >
                ← タイトルへ
              </button>
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setYakuListOpen(true)}
                className="px-3.5 py-1.5 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-700 text-xs font-bold flex items-center gap-1.5 transition"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#146c3f]" /> 役一覧
              </button>
              {onOpenPaifu && (
                <button
                  type="button"
                  onClick={() => onOpenPaifu()}
                  className="px-3.5 py-1.5 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-700 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <History className="w-3.5 h-3.5 text-[#146c3f]" /> 牌譜再生
                </button>
              )}
              {onOpenStats && (
                <button
                  type="button"
                  onClick={onOpenStats}
                  className="px-3.5 py-1.5 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-700 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <BarChart3 className="w-3.5 h-3.5 text-[#146c3f]" /> 戦績・データ
                </button>
              )}
            </div>
          </div>

          {/* タイトル */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-stone-200 pb-3">
            <div>
              <p className="text-[11px] tracking-[0.25em] text-[#146c3f] font-bold">
                すけじゃん
              </p>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                透雀　対局ロビー
              </h2>
            </div>
            <p className="text-xs text-stone-500">
              25,000点持ち・1翻縛り・赤ドラなし・食いタンあり
            </p>
          </div>

          {/* 対局規定 */}
          <div className="bg-stone-50 border border-stone-200 rounded-lg p-3.5 text-xs space-y-2">
            <p className="font-bold text-slate-900 border-b border-stone-200 pb-1">
              対局規定
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-stone-600">
              <p>・全136枚のうち各牌種3枚が透明牌、1枚だけが非公開の黒牌</p>
              <p>・CPUは黒牌を他牌の中に紛れ込ませるブラフ理牌を行います</p>
              <p>・ポン・チー・暗槓/加槓/大明槓（槓ドラ増加）・各種役満に対応</p>
              <p>・局終了時に全員の黒牌を公開し、全手順は牌譜へ自動保存</p>
            </div>
          </div>

          {/* メイン2カラム：1人対局 ／ 合言葉オンライン対戦 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
            {/* 左：1人対局 */}
            <div className="bg-stone-50 border border-stone-200 rounded-lg p-4 sm:p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-2">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    1人対局（対CPU）
                  </h3>
                  <div className="flex rounded overflow-hidden border border-stone-300">
                    <button
                      type="button"
                      onClick={() => setMatchLength('tonpuu')}
                      className={`px-3 py-1 text-xs font-bold transition ${
                        matchLength === 'tonpuu'
                          ? 'bg-[#146c3f] text-white'
                          : 'bg-white text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      東風戦
                    </button>
                    <button
                      type="button"
                      onClick={() => setMatchLength('hanchan')}
                      className={`px-3 py-1 text-xs font-bold border-l border-stone-300 transition ${
                        matchLength === 'hanchan'
                          ? 'bg-[#146c3f] text-white'
                          : 'bg-white text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      東南戦
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-700">
                  <label className="flex items-center gap-1.5 cursor-pointer bg-white px-2.5 py-1.5 rounded border border-stone-300 font-medium">
                    <input
                      type="checkbox"
                      checked={autoSort}
                      onChange={(e) => setAutoSort(e.target.checked)}
                      className="accent-[#146c3f]"
                    />
                    自動理牌
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer bg-white px-2.5 py-1.5 rounded border border-stone-300 font-medium">
                    <input
                      type="checkbox"
                      checked={noCall}
                      onChange={(e) => setNoCall(e.target.checked)}
                      className="accent-[#146c3f]"
                    />
                    鳴きなし
                  </label>
                  <button
                    type="button"
                    onClick={() => setCpuDelayMs((d) => (d === 1100 ? 550 : 1100))}
                    className="px-2.5 py-1.5 rounded bg-white hover:bg-stone-100 border border-stone-300 text-xs font-bold text-stone-700"
                  >
                    打牌速度: {cpuDelayMs === 1100 ? '通常' : '高速'}
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleStartMatch(undefined)}
                className="w-full py-3 rounded-lg bg-[#146c3f] hover:bg-[#0f5430] text-white font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 shadow-sm transition"
              >
                <Play className="w-4 h-4 fill-current" />
                対局を開始する
              </button>
            </div>

            {/* 右：合言葉オンライン対戦 */}
            <div className="bg-stone-50 border border-stone-200 rounded-lg p-4 sm:p-5 flex flex-col justify-between gap-4 text-xs">
              <div className="flex items-center justify-between gap-2 border-b border-stone-200 pb-2">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#146c3f]" />
                  <h3 className="text-sm sm:text-base font-bold text-slate-900">
                    合言葉オンライン対戦
                  </h3>
                </div>
                <span className="text-[11px] font-bold text-stone-500">
                  不足分はCPU補充
                </span>
              </div>

              {!onlineRoom ? (
                <div className="space-y-3 flex-1 flex flex-col justify-between">
                  <p className="text-[11px] text-stone-600">
                    同じ合言葉を入力した友人同士でマッチングします（1〜4人、空席はCPUが埋まります）。
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={onlineNickname}
                      onChange={(e) => setOnlineNickname(e.target.value)}
                      maxLength={12}
                      placeholder="名前"
                      className="px-3 py-2 rounded bg-white border border-stone-300 text-slate-900 text-sm focus:outline-none focus:border-[#146c3f]"
                    />
                    <input
                      type="text"
                      value={onlinePassphrase}
                      onChange={(e) => setOnlinePassphrase(e.target.value)}
                      maxLength={24}
                      placeholder="合言葉（例: room-1）"
                      className="px-3 py-2 rounded bg-white border border-stone-300 text-slate-900 text-sm focus:outline-none focus:border-[#146c3f]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!onlinePassphrase.trim()}
                    onClick={handleJoinOnlineRoom}
                    className="w-full py-3 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-40 text-white font-bold text-sm sm:text-base shadow-sm transition"
                  >
                    合言葉ルームへ入室
                  </button>
                </div>
              ) : (
                <div className="space-y-3 flex-1 flex flex-col justify-between">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-[#146c3f] text-white font-bold">
                        {onlineRoom.roomKey}
                      </span>
                      <span className="text-[11px] font-bold text-[#146c3f]">
                        {onlineRoom.mode === 'supabase'
                          ? 'オンライン同期中'
                          : (() => {
                              const d = getSupabaseDiagnostics();
                              return `ローカル同期 (URL:${d.hasUrl ? '○' : '×'} KEY:${d.hasKey ? '○' : '×'})`;
                            })()}
                      </span>
                      <span className="text-[11px] text-stone-500">
                        ({onlineStatus === 'connected' ? '接続済' : '接続中'})
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleLeaveOnlineRoom}
                      className="px-3 py-1 rounded bg-stone-200 hover:bg-stone-300 border border-stone-300 text-stone-800 font-bold"
                    >
                      退室
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {([0, 1, 2, 3] as SeatIndex[]).map((seatIdx) => {
                      const p = participants[seatIdx];
                      const isMe = p?.clientId === onlineRoom.clientId;
                      return (
                        <div
                          key={seatIdx}
                          className={`p-2 rounded border ${
                            p
                              ? isMe
                                ? 'bg-emerald-50 border-[#146c3f] text-slate-900'
                                : 'bg-white border-stone-300 text-slate-900'
                              : 'bg-stone-100 border-stone-200 text-stone-500'
                          }`}
                        >
                          <p className="text-[10px] font-bold text-[#146c3f]">
                            {['席1 (ホスト)', '席2', '席3', '席4'][seatIdx]}
                          </p>
                          <p className="font-bold truncate">
                            {p ? `${p.name}${isMe ? ' (あなた)' : ''}` : 'CPU'}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-stone-600 font-medium">
                      人間 {participants.length}人 / CPU {4 - participants.length}体
                    </span>
                    {isOnlineHost ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setMatchLength((m) =>
                              m === 'tonpuu' ? 'hanchan' : 'tonpuu'
                            )
                          }
                          className="px-3 py-2 rounded bg-white hover:bg-stone-100 border border-stone-300 text-slate-800 font-bold text-xs"
                        >
                          {matchLength === 'tonpuu' ? '東風戦' : '東南戦'}
                        </button>
                        <button
                          type="button"
                          onClick={handleStartOnlineMatch}
                          className="px-5 py-2 rounded-lg bg-[#146c3f] hover:bg-[#0f5430] text-white font-bold text-xs sm:text-sm shadow-sm"
                        >
                          対局開始
                        </button>
                      </div>
                    ) : (
                      <span className="text-amber-700 font-bold">
                        ホストの開始待ち…
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        <YakuListModal open={yakuListOpen} onClose={() => setYakuListOpen(false)} />
      </div>
    );
  }

  const shimoSeat = ((mySeat + 1) % 4) as SeatIndex;
  const toimenSeat = ((mySeat + 2) % 4) as SeatIndex;
  const kamiSeat = ((mySeat + 3) % 4) as SeatIndex;

  const human = match.players[mySeat];
  const shimo = match.players[shimoSeat]; // 右
  const toimen = match.players[toimenSeat]; // 上
  const kami = match.players[kamiSeat]; // 左
  const remainingDraws = Math.max(0, match.deadWallEndIndex - match.wallIndex);
  const lastDiscardUid = match.lastDiscard?.tile.uid;
  const roundWindLabel = match.roundWind === 28 ? '南' : '東';
  const matchLengthLabel =
    (match.matchLength ?? 'tonpuu') === 'hanchan' ? '東南戦' : '東風戦';

  const sortedStandings = [...match.players].sort((a, b) => b.score - a.score);
  const humanRank = sortedStandings.findIndex((p) => p.seat === mySeat) + 1;

  const isCallPrompt =
    match.phase === 'call_prompt' &&
    (match.callPromptSeat ?? 0) === mySeat &&
    Boolean(match.humanCalls) &&
    Boolean(match.lastDiscard);

  return (
    <div
      ref={tableWrapperRef}
      className={`h-full flex flex-col bg-[#edf1ee] overflow-hidden ${
        isFullscreen
          ? 'fixed inset-0 z-50 p-2 mobile-land:!p-0.5'
          : 'p-2 sm:p-3 gap-2 mobile-land:!p-0.5 mobile-land:!gap-0.5'
      }`}
    >
      {/* 上部コントロールバー（スマホ縦は折り返し、横画面は1行スリム化） */}
      <div className="min-h-9 mobile-land:!min-h-0 shrink-0 flex flex-wrap items-center justify-between gap-1.5 mobile-land:!gap-1 bg-white border border-stone-300 rounded-lg px-2 sm:px-3 py-1 mobile-land:!py-0.5 mobile-land:!px-2 shadow-sm text-[11px] sm:text-xs mobile-land:!text-[10px]">
        <div className="flex items-center gap-2 tabular-nums">
          <span className="px-2 py-0.5 rounded bg-[#146c3f] text-white font-bold">
            {matchLengthLabel} {roundWindLabel}{match.kyoku}局 {match.honba}本場
          </span>
          {onlineRoom && (
            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-300 font-bold text-[10px]">
              対人戦: {onlineRoom.roomKey}
            </span>
          )}
          {match.seed && (
            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-bold text-[10px]">
              {match.seed}
            </span>
          )}
          <span className="text-stone-600 hidden sm:inline">
            {match.phase === 'riipai_prep'
              ? `理牌タイム（残り ${riipaiSecondsLeft}秒）`
              : match.phase === 'player_action'
              ? match.currentTurnSeat === mySeat
                ? human.isRiichi
                  ? '立直中（自動ツモ切り）'
                  : match.currentTsumo
                  ? 'あなたのツモ番'
                  : '鳴き後：打牌選択'
                : `${match.players[match.currentTurnSeat].name} 思考中`
              : match.phase === 'cpu_thinking'
              ? `${match.players[match.currentTurnSeat].name} 思考中`
              : match.phase === 'call_prompt'
              ? isCallPrompt
                ? '鳴き・ロン選択'
                : `${match.players[match.callPromptSeat ?? 0].name} 確認中`
              : '局終了'}
          </span>
          {onlineRoom &&
            (match.phase === 'player_action' || match.phase === 'call_prompt') && (
              <span
                className={`px-2 py-0.5 rounded font-black text-[11px] border ${
                  turnSecondsLeft <= 5
                    ? 'bg-rose-600 text-white border-rose-700 animate-pulse'
                    : 'bg-stone-900 text-amber-300 border-stone-700'
                }`}
              >
                持時間 {turnSecondsLeft}秒
              </span>
            )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setNoCall((v) => !v)}
            className={`px-2.5 py-1 rounded border font-bold transition ${
              noCall
                ? 'bg-rose-600 text-white border-rose-700'
                : 'bg-stone-100 hover:bg-stone-200 border-stone-300 text-stone-700'
            }`}
          >
            鳴きなし: {noCall ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={() => {
              setAutoSort((v) => {
                if (!v) {
                  setReorderTapMode(false);
                  setMoveSourceUid(null);
                }
                return !v;
              });
            }}
            className={`px-2 sm:px-2.5 py-1 rounded border font-bold transition ${
              !autoSort
                ? 'bg-amber-100 text-amber-900 border-amber-400'
                : 'bg-stone-100 hover:bg-stone-200 border-stone-300 text-stone-700'
            }`}
          >
            自動理牌: {autoSort ? 'ON' : 'OFF'}
          </button>
          {!autoSort && (
            <>
              <button
                type="button"
                onClick={() => {
                  setReorderTapMode((v) => !v);
                  setMoveSourceUid(null);
                }}
                className={`px-2 sm:px-2.5 py-1 rounded border font-bold transition ${
                  reorderTapMode
                    ? 'bg-amber-500 text-slate-950 border-amber-600'
                    : 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300'
                }`}
              >
                {reorderTapMode ? '移動中(完了)' : 'タップ移動'}
              </button>
              <button
                type="button"
                onClick={() => dispatchPlayerAction({ kind: 'sort_manual' })}
                className="px-2 sm:px-2.5 py-1 rounded bg-[#146c3f] hover:bg-[#0f5430] text-white font-bold"
              >
                整列
              </button>
            </>
          )}
          <label className="hidden md:flex items-center gap-1 text-stone-700 cursor-pointer ml-1">
            <input
              type="checkbox"
              checked={oneClickDiscard}
              onChange={(e) => {
                setOneClickDiscard(e.target.checked);
                setSelectedUid(null);
              }}
              className="accent-[#146c3f]"
            />
            1クリック打牌
          </label>
          <button
            type="button"
            onClick={() => setCpuDelayMs((d) => (d === 1100 ? 550 : 1100))}
            className="px-2.5 py-1 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-700 font-bold"
          >
            速度: {cpuDelayMs === 1100 ? 'ゆっくり' : '速い'}
          </button>
          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            className={`px-2 sm:px-2.5 py-1 rounded border font-bold flex items-center gap-1 transition ${
              soundEnabled
                ? 'bg-stone-100 hover:bg-stone-200 border-stone-300 text-stone-700'
                : 'bg-stone-200 border-stone-400 text-stone-500'
            }`}
          >
            {soundEnabled ? (
              <>
                <Volume2 className="w-3.5 h-3.5" /> 音ON
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5" /> 消音
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setYakuListOpen(true)}
            className="px-2 sm:px-2.5 py-1 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-700 font-bold flex items-center gap-1"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#146c3f]" /> 役一覧
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="px-2.5 py-1 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-700 font-bold flex items-center gap-1"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" /> 解除
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" /> 全画面
              </>
            )}
          </button>
          {!onlineRoom && (
            <button
              type="button"
              onClick={handleRestartMatch}
              className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-white font-bold flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" /> やり直す
            </button>
          )}
          <button
            type="button"
            onClick={handleRequestLobbyReturn}
            className="px-2.5 py-1 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-700 font-bold"
          >
            {onlineRoom && match.phase !== 'match_end'
              ? lobbyVote
                ? '同意待ち中...'
                : 'ロビーへ(同意)'
              : 'ロビーへ'}
          </button>
        </div>
      </div>

      {/* === 1画面完結 麻雀卓 (木枠 #6b4423 + ラシャ #146c3f) === */}
      <div className="flex-1 min-h-0 mahjong-table-bg border-[6px] mobile-land:!border-[3px] border-[#6b4423] rounded-xl p-2 sm:p-3 mobile-land:!p-1 shadow-lg flex flex-col justify-between relative overflow-hidden text-white">
        {/* 左上：ドラ表示牌パネル（透明牌/黒牌の区別＋槓ドラ増加を一覧表示） */}
        <div className="absolute top-1.5 left-1.5 sm:top-2.5 sm:left-2.5 z-20 bg-[#14171a]/90 border border-[#e0b868]/60 rounded-lg px-1.5 sm:px-2.5 py-1 sm:py-1.5 shadow-lg space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[9px] sm:text-[10px] font-bold text-[#e0b868]">
              ドラ表示牌
            </span>
            <span className="text-[9px] sm:text-[10px] font-bold text-stone-300">
              ドラ: {activeDoraIndicators.map((ind) => TILE_NAMES[getDoraFromIndicator(ind.typeId)]).join('・')}
            </span>
          </div>
          <div className="flex items-center gap-1">
            {activeDoraIndicators.map((ind, idx) => (
              <div key={`${ind.uid}-${idx}`} className="flex flex-col items-center gap-0.5">
                <MahjongTile tile={ind} size="xxs" isDora />
                <span
                  className={`px-1 rounded text-[8px] sm:text-[9px] font-black leading-tight ${
                    ind.isGlass
                      ? 'bg-cyan-500/30 text-cyan-200 border border-cyan-300/50'
                      : 'bg-stone-900 text-amber-300 border border-amber-400/70'
                  }`}
                >
                  {ind.isGlass ? '透' : '黒'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 理牌タイムオーバーレイ */}
        {match.phase === 'riipai_prep' && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none bg-slate-950/90 border-2 border-amber-400 rounded-xl px-6 py-3 shadow-2xl text-center space-y-1">
            <p className="text-base sm:text-xl font-black text-amber-300 tabular-nums">
              理牌タイム　開始まで {riipaiSecondsLeft}秒
            </p>
            <p className="text-[11px] sm:text-xs text-stone-200">
              自動理牌OFFの場合はこの間に手牌を並び替えできます
            </p>
          </div>
        )}

        {/* ロビー帰還 同意投票バナー */}
        {lobbyVote && (
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-40 bg-slate-950/95 border-2 border-amber-400 rounded-xl px-4 py-3 shadow-2xl flex flex-wrap items-center justify-center gap-3 max-w-[94%]">
            <span className="text-xs sm:text-sm font-bold text-white">
              {lobbyVote.requesterName}さんが「ロビーへ戻る」を提案中（同意{' '}
              {lobbyVote.agreedSeats.length}/
              {match.players.filter((p) => p.isHuman).length}人）
            </span>
            {!lobbyVote.agreedSeats.includes(mySeat) ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleReplyLobbyVote(true)}
                  className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs"
                >
                  賛成して戻る
                </button>
                <button
                  type="button"
                  onClick={() => handleReplyLobbyVote(false)}
                  className="px-4 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-black text-xs"
                >
                  反対（続行）
                </button>
              </div>
            ) : (
              <span className="text-xs text-amber-300 font-bold">
                他プレイヤーの回答待ち…
              </span>
            )}
          </div>
        )}

        {lobbyVoteNotice && (
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-40 bg-stone-900/95 border border-stone-500 rounded-lg px-4 py-2 text-xs font-bold text-white shadow-lg">
            {lobbyVoteNotice}
          </div>
        )}
        {/* 立直・鳴き 通知（卓の中央に表示・absolute配置で0pxレイアウト揺れ） */}
        <div
          className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none ${
            callBanner ? 'visible' : 'invisible'
          }`}
        >
          {callBanner && (
            <div
              className={`px-6 py-2.5 rounded-lg border-2 font-black text-base sm:text-lg shadow-2xl flex items-center gap-2.5 whitespace-nowrap ${
                callBanner.kind === 'riichi'
                  ? 'bg-rose-700 border-amber-300 text-white'
                  : callBanner.kind === 'pon'
                  ? 'bg-emerald-700 border-emerald-300 text-white'
                  : callBanner.kind === 'chi'
                  ? 'bg-sky-700 border-sky-300 text-white'
                  : 'bg-amber-700 border-amber-300 text-white'
              }`}
            >
              <span>{callBanner.playerName}</span>
              <span className="text-amber-200">{callBanner.actionLabel}</span>
              {callBanner.tileName && (
                <span className="text-sm bg-black/35 px-2 py-0.5 rounded text-white">
                  {callBanner.tileName}
                </span>
              )}
            </div>
          )}
        </div>

        {/* 1. 対面（上辺：横画面時は名前と手牌を横並びにして縦幅を節約） */}
        <div className="shrink-0 flex flex-col mobile-land:!flex-row mobile-land:!justify-center items-center gap-1 mobile-land:!gap-2">
          <div
            className={`flex items-center gap-2 text-[11px] bg-[#14171a] px-2.5 py-0.5 border tabular-nums ${
              toimen.isRiichi ? 'border-[#b32424]' : 'border-[#363a44]'
            }`}
          >
            <span className="font-bold text-[#e0b868]">
              {getWashizuSeatWindLabel(toimenSeat, match.dealerSeat)}
            </span>
            <span className="font-bold text-[#f7f5eb]">{toimen.name}</span>
            <span className="font-bold text-[#e0b868]">
              {toimen.score.toLocaleString()}
            </span>
            {toimen.isRiichi && (
              <span className="px-1 bg-[#b32424] text-[#f7f5eb] text-[10px] font-bold">
                立直
              </span>
            )}
          </div>
          <div className="flex items-center justify-center gap-1 sm:gap-2">
            <MeldStrip melds={toimen.melds} seatPosition="top" />
            <div className="flex flex-row-reverse justify-center gap-px sm:gap-0.5">
              {toimen.hand.map((t) => (
                <RotatedTile
                  key={t.uid}
                  tile={toVisibleOpponentTile(t)}
                  angle={180}
                  tileSize="xxs"
                />
              ))}
            </div>
          </div>
        </div>

        {/* 2. 中央卓エリア（上家・十字河4つ＋コンパス・下家） */}
        <div className="flex-1 min-h-0 grid grid-cols-12 gap-0.5 sm:gap-1.5 items-center my-0.5 sm:my-1">
          {/* 左：上家 */}
          <div className="col-span-2 flex flex-col items-center gap-0.5 sm:gap-1">
            <div
              className={`flex flex-wrap items-center justify-center gap-0.5 sm:gap-1 text-[9px] sm:text-[10px] bg-[#14171a] px-1 sm:px-1.5 py-0.5 border tabular-nums ${
                kami.isRiichi ? 'border-[#b32424]' : 'border-[#363a44]'
              }`}
            >
              <span className="font-bold text-[#e0b868]">
                {getWashizuSeatWindLabel(kamiSeat, match.dealerSeat)}
              </span>
              <span className="font-bold text-[#f7f5eb] max-w-[44px] sm:max-w-none truncate">{kami.name}</span>
              <span className="font-bold text-[#e0b868]">
                {kami.score.toLocaleString()}
              </span>
              {kami.isRiichi && (
                <span className="px-0.5 sm:px-1 bg-[#b32424] text-[#f7f5eb] text-[8px] sm:text-[9px] font-bold">
                  立直
                </span>
              )}
            </div>
            <div className="flex flex-col gap-px sm:gap-0.5 items-center">
              {kami.hand.map((t) => (
                <RotatedTile
                  key={t.uid}
                  tile={toVisibleOpponentTile(t)}
                  angle={90}
                  tileSize="xxs"
                />
              ))}
            </div>
            <MeldStrip melds={kami.melds} seatPosition="left" />
          </div>

          {/* 中央：十字の河 ＋ 中央コンパス */}
          <div className="col-span-8 flex flex-col items-center justify-center gap-1 sm:gap-1.5">
            <div className="w-[138px] sm:w-[200px] md:w-[224px] lg:w-[252px]">
              <RiverGrid
                discards={toimen.discards}
                lastDiscardUid={lastDiscardUid}
                label="対面の河"
                seatPosition="top"
              />
            </div>

            <div className="flex items-center justify-center gap-1 sm:gap-1.5">
              <RiverGrid
                discards={kami.discards}
                lastDiscardUid={lastDiscardUid}
                label="上家の河"
                seatPosition="left"
              />

              {/* 卓中央コンパス（等幅数字 tabular-nums） */}
              <div className="w-[96px] sm:w-[158px] md:w-[172px] lg:w-[190px] h-[124px] sm:h-[174px] md:h-[196px] lg:h-[224px] bg-[#14171a] border-2 border-[#e0b868]/60 p-1 sm:p-2 flex flex-col justify-between text-center tabular-nums">
                <div className="text-[8px] sm:text-[10px] flex items-center justify-between text-[#9ca3af]">
                  <span className={match.currentTurnSeat === toimenSeat ? 'text-[#e0b868] font-bold' : ''}>
                    対:{getWashizuSeatWindLabel(toimenSeat, match.dealerSeat)}
                  </span>
                  <span className="text-[#f7f5eb] font-bold">残 {remainingDraws}</span>
                </div>

                <div className="border-y border-[#2c3038] py-0.5 sm:py-1.5 space-y-0.5 sm:space-y-1">
                  <p className="text-[10px] sm:text-xs font-bold text-[#e0b868]">
                    {roundWindLabel}{match.kyoku}局 {match.honba}本場
                  </p>
                  <p className="text-[9px] sm:text-[10px] text-[#d1d5db]">
                    ドラ {activeDoraIndicators.length}枚 ({TILE_NAMES[doraTileId]}等)
                  </p>
                  <p className="text-[9px] sm:text-[10px] text-[#b32424] font-bold h-3 sm:h-3.5">
                    {match.riichiSticks > 0 ? `供託 ${match.riichiSticks}本` : ''}
                  </p>
                </div>

                <div className="text-[8px] sm:text-[10px] flex items-center justify-between text-[#9ca3af]">
                  <span className={match.currentTurnSeat === kamiSeat ? 'text-[#e0b868] font-bold' : ''}>
                    上:{getWashizuSeatWindLabel(kamiSeat, match.dealerSeat)}
                  </span>
                  <span className={match.currentTurnSeat === mySeat ? 'text-[#e0b868] font-bold' : ''}>
                    自:{getWashizuSeatWindLabel(mySeat, match.dealerSeat)}
                  </span>
                  <span className={match.currentTurnSeat === shimoSeat ? 'text-[#e0b868] font-bold' : ''}>
                    下:{getWashizuSeatWindLabel(shimoSeat, match.dealerSeat)}
                  </span>
                </div>
              </div>

              <RiverGrid
                discards={shimo.discards}
                lastDiscardUid={lastDiscardUid}
                label="下家の河"
                seatPosition="right"
              />
            </div>

            <div className="w-[138px] sm:w-[200px] md:w-[224px] lg:w-[252px]">
              <RiverGrid
                discards={human.discards}
                lastDiscardUid={lastDiscardUid}
                label="あなたの河"
                seatPosition="bottom"
              />
            </div>
          </div>

          {/* 右：下家 */}
          <div className="col-span-2 flex flex-col items-center gap-0.5 sm:gap-1">
            <div
              className={`flex flex-wrap items-center justify-center gap-0.5 sm:gap-1 text-[9px] sm:text-[10px] bg-[#14171a] px-1 sm:px-1.5 py-0.5 border tabular-nums ${
                shimo.isRiichi ? 'border-[#b32424]' : 'border-[#363a44]'
              }`}
            >
              <span className="font-bold text-[#e0b868]">
                {getWashizuSeatWindLabel(shimoSeat, match.dealerSeat)}
              </span>
              <span className="font-bold text-[#f7f5eb] max-w-[44px] sm:max-w-none truncate">{shimo.name}</span>
              <span className="font-bold text-[#e0b868]">
                {shimo.score.toLocaleString()}
              </span>
              {shimo.isRiichi && (
                <span className="px-0.5 sm:px-1 bg-[#b32424] text-[#f7f5eb] text-[8px] sm:text-[9px] font-bold">
                  立直
                </span>
              )}
            </div>
            <MeldStrip melds={shimo.melds} seatPosition="right" />
            <div className="flex flex-col-reverse gap-px sm:gap-0.5 items-center">
              {shimo.hand.map((t) => (
                <RotatedTile
                  key={t.uid}
                  tile={toVisibleOpponentTile(t)}
                  angle={-90}
                  tileSize="xxs"
                />
              ))}
            </div>
          </div>
        </div>

        {/* 大きな鳴き・ロン フローティングバー（押しやすさ重視・レイアウト揺れゼロ） */}
        {isCallPrompt && match.humanCalls && match.lastDiscard && (
          <div className="absolute bottom-[170px] sm:bottom-[118px] left-1/2 -translate-x-1/2 z-30 bg-slate-950/95 border-2 border-amber-400 rounded-xl px-3 sm:px-4 py-2 sm:py-3 shadow-2xl flex flex-wrap items-center justify-center gap-2 sm:gap-2.5 max-w-[96%]">
            <div className="flex items-center gap-2 mr-1">
              <MahjongTile tile={match.lastDiscard.tile} size="sm" />
              <span className="text-xs sm:text-sm font-bold text-white whitespace-nowrap">
                {match.players[match.lastDiscard.seat].name}「
                {TILE_NAMES[match.lastDiscard.tile.typeId]}」
              </span>
            </div>

            {match.humanCalls.canRon && (
              <button
                type="button"
                onClick={handleHumanRon}
                className="px-6 py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 border border-amber-300 text-white font-black text-sm sm:text-base shadow-lg"
              >
                ロン！ ({match.humanCalls.canRon.rankName})
              </button>
            )}
            {match.humanCalls.canPon && (
              <button
                type="button"
                onClick={handleHumanPon}
                className="px-6 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm sm:text-base shadow-lg"
              >
                ポン
              </button>
            )}
            {match.humanCalls.chiOptions.length === 1 && (
              <button
                type="button"
                onClick={() => handleHumanChi(match.humanCalls!.chiOptions[0])}
                className="px-6 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-black text-sm sm:text-base shadow-lg"
              >
                チー
              </button>
            )}
            {match.humanCalls.chiOptions.length > 1 && (
              <button
                type="button"
                onClick={() => setChiPickerOpen((prev) => !prev)}
                className="px-6 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-black text-sm sm:text-base shadow-lg"
              >
                チー ({match.humanCalls.chiOptions.length}通り)
              </button>
            )}
            {match.humanCalls.canDaiminkan && (
              <button
                type="button"
                onClick={handleHumanKan}
                className="px-6 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm sm:text-base shadow-lg"
              >
                カン
              </button>
            )}
            <button
              type="button"
              onClick={handleSkipCall}
              className="px-5 py-2.5 rounded-lg bg-stone-700 hover:bg-stone-600 text-stone-100 font-bold text-sm flex items-center gap-1"
            >
              <SkipForward className="w-4 h-4" /> スルー
            </button>
          </div>
        )}

        {/* チー組み合わせ選択（floating overlay、レイアウト揺れゼロ） */}
        {chiPickerOpen && isCallPrompt && match.humanCalls && (
          <div className="absolute bottom-[242px] sm:bottom-[194px] left-1/2 -translate-x-1/2 z-30 bg-[#14171a] border-2 border-[#e0b868] rounded-lg p-2.5 flex items-center gap-2.5 shadow-xl">
            <span className="text-xs font-bold text-[#e0b868]">チー選択:</span>
            {match.humanCalls.chiOptions.map((opt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleHumanChi(opt)}
                className="flex items-center gap-0.5 bg-[#22252b] hover:bg-[#2c3038] border border-[#e0b868]/60 p-1.5 rounded"
              >
                {opt.previewTileIds.map((tid, i) => (
                  <MahjongTile key={i} tile={{ typeId: tid }} size="sm" />
                ))}
              </button>
            ))}
          </div>
        )}

        {/* 大きな立直・ツモ・暗槓・加槓 フローティングバー（押しやすさ重視・レイアウト揺れゼロ） */}
        {!isCallPrompt &&
          match.phase === 'player_action' &&
          match.currentTurnSeat === mySeat &&
          (canDeclareRiichiNow ||
            Boolean(humanTsumoWin) ||
            availableSelfKans.ankanTypeIds.length > 0 ||
            availableSelfKans.kakanTiles.length > 0) && (
            <div className="absolute bottom-[170px] sm:bottom-[116px] left-1/2 -translate-x-1/2 z-30 bg-slate-950/95 border-2 border-[#e0b868] rounded-xl px-3 sm:px-4 py-2 sm:py-2.5 shadow-2xl flex flex-wrap items-center justify-center gap-2 sm:gap-3 max-w-[96%]">
              {canDeclareRiichiNow && (
                <button
                  type="button"
                  onClick={() => setRiichiArmed((prev) => !prev)}
                  className={`px-7 py-2.5 rounded-lg font-black text-sm sm:text-base border-2 shadow-lg transition ${
                    riichiArmed
                      ? 'bg-[#b32424] border-[#e0b868] text-white'
                      : 'bg-rose-700 hover:bg-rose-600 border-rose-400 text-white'
                  }`}
                >
                  {riichiArmed ? '立直宣言中（切る牌を選択 / クリックで取消）' : '立直 (リーチ)'}
                </button>
              )}

              {availableSelfKans.ankanTypeIds.map((tid) => (
                <button
                  key={`ankan-${tid}`}
                  type="button"
                  onClick={() => {
                    setRiichiArmed(false);
                    setSelectedUid(null);
                    dispatchPlayerAction({ kind: 'ankan', typeId: tid, autoSort });
                  }}
                  className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 border-2 border-indigo-300 text-white font-black text-sm shadow-lg"
                >
                  暗槓 ({TILE_NAMES[tid]})
                </button>
              ))}

              {availableSelfKans.kakanTiles.map((kt) => (
                <button
                  key={`kakan-${kt.uid}`}
                  type="button"
                  onClick={() => {
                    setRiichiArmed(false);
                    setSelectedUid(null);
                    dispatchPlayerAction({ kind: 'kakan', tileUid: kt.uid, autoSort });
                  }}
                  className="px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 border-2 border-indigo-300 text-white font-black text-sm shadow-lg"
                >
                  加槓 ({TILE_NAMES[kt.typeId]})
                </button>
              ))}

              {humanTsumoWin && (
                <button
                  type="button"
                  onClick={handleHumanTsumo}
                  className="px-7 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 border-2 border-amber-200 text-slate-950 font-black text-sm sm:text-base shadow-lg"
                >
                  ツモ！ ({humanTsumoWin.rankName})
                </button>
              )}
            </div>
          )}

        {/* 3. 自分の下部エリア（すべて固定高さで上下ブレを完全防止） */}
        <div className="shrink-0 space-y-0.5 sm:space-y-1">
          {/* 固定高さアクションスロット */}
          <div className="h-8 mobile-land:!h-6 sm:h-10 flex items-center justify-between px-1.5 sm:px-2 bg-[#14171a]/85 border border-white/10">
            <div className="flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-xs tabular-nums overflow-hidden">
              <span className="px-1 sm:px-1.5 py-0.5 bg-[#e0b868] text-[#1a1c20] font-bold shrink-0">
                {getWashizuSeatWindLabel(mySeat, match.dealerSeat)}家
              </span>
              <span className="font-bold text-[#f7f5eb] truncate">
                {human.name}：{human.score.toLocaleString()}点
              </span>
              <span
                className={`text-[10px] sm:text-[11px] font-bold shrink-0 ${
                  waitPreview.waits.length > 0 ? 'visible text-[#e0b868]' : 'invisible'
                }`}
              >
                （{waitPreview.label}）
              </span>
              <div
                className={`flex items-center gap-0.5 shrink-0 ${
                  waitPreview.waits.length > 0 ? 'visible' : 'invisible'
                }`}
              >
                {waitPreview.waits.slice(0, 6).map((tid) => (
                  <MahjongTile key={tid} tile={{ typeId: tid }} size="xxs" />
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!autoSort && !human.isRiichi && (
                <span className="text-[10px] sm:text-[11px] font-bold text-[#e0b868] hidden sm:inline">
                  {reorderTapMode
                    ? 'タップ移動中：動かしたい牌→移動先をタップ'
                    : '手動理牌中：ドラッグまたは「タップ移動」で並び替え可'}
                </span>
              )}
            </div>
          </div>

          {/* 自分の手牌 (スマホ縦画面は7枚×2段で大型表示、PCは1列ゆったり表示) */}
          <div className="min-h-[126px] sm:min-h-0 sm:h-[68px] flex flex-wrap items-center justify-center gap-1.5 sm:gap-3 bg-black/25 border border-white/10 px-1 sm:px-2 py-1 sm:py-0">
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-1 sm:gap-1 max-w-[332px] sm:max-w-none">
              {human.hand.map((tile) => {
                const canDrag = !autoSort && !human.isRiichi;
                const isMoveInteractive = !autoSort && reorderTapMode && !human.isRiichi;
                return (
                  <div
                    key={tile.uid}
                    draggable={canDrag}
                    onDragStart={() => handleTileDragStart(tile.uid)}
                    onDragOver={(e) => handleTileDragOver(e, tile.uid)}
                    onDrop={(e) => handleTileDrop(e, tile.uid)}
                    onDragEnd={handleTileDragEnd}
                    className={`${canDrag ? 'cursor-grab active:cursor-grabbing' : ''} ${
                      draggingUid === tile.uid ? 'opacity-40' : ''
                    } ${
                      dragOverUid === tile.uid && draggingUid !== tile.uid
                        ? 'ring-2 ring-amber-400 rounded'
                        : ''
                    }`}
                  >
                    <MahjongTile
                      tile={tile}
                      size="md"
                      isDora={doraTileIds.has(tile.typeId)}
                      selected={selectedUid === tile.uid || moveSourceUid === tile.uid}
                      disabled={
                        !isMoveInteractive &&
                        (match.phase !== 'player_action' ||
                          match.currentTurnSeat !== mySeat ||
                          human.isRiichi)
                      }
                      onClick={() => handleTileClick(tile.uid)}
                    />
                  </div>
                );
              })}
              {match.currentTurnSeat === mySeat && match.currentTsumo && (
                <div
                  key={match.currentTsumo.uid}
                  draggable={!autoSort && !human.isRiichi}
                  onDragStart={() => handleTileDragStart(match.currentTsumo!.uid)}
                  onDragOver={(e) => handleTileDragOver(e, match.currentTsumo!.uid)}
                  onDrop={(e) => handleTileDrop(e, match.currentTsumo!.uid)}
                  onDragEnd={handleTileDragEnd}
                  className={`${!autoSort && !human.isRiichi ? 'cursor-grab active:cursor-grabbing' : ''} ${
                    draggingUid === match.currentTsumo.uid ? 'opacity-40' : ''
                  } ${
                    dragOverUid === match.currentTsumo.uid &&
                    draggingUid !== match.currentTsumo.uid
                      ? 'ring-2 ring-amber-400 rounded'
                      : ''
                  }`}
                >
                  <MahjongTile
                    tile={match.currentTsumo}
                    size="md"
                    isTsumo
                    isDora={doraTileIds.has(match.currentTsumo.typeId)}
                    selected={
                      selectedUid === match.currentTsumo.uid ||
                      moveSourceUid === match.currentTsumo.uid
                    }
                    disabled={
                      !(!autoSort && reorderTapMode && !human.isRiichi) &&
                      (match.phase !== 'player_action' || human.isRiichi)
                    }
                    onClick={() => handleTileClick(match.currentTsumo!.uid)}
                  />
                </div>
              )}
            </div>
            <MeldStrip melds={human.melds} size="xs" />
          </div>
        </div>

        {/* === 局終了モーダルオーバーレイ（レイアウト揺れゼロ） === */}
        {match.phase === 'round_end' && match.roundResult && (
          <div className="absolute inset-0 z-40 bg-black/75 flex items-center justify-center p-3">
            <div className="w-full max-w-2xl bg-[#1a1c20] border-2 border-[#e0b868] p-4 space-y-3 max-h-full overflow-y-auto">
              {match.roundResult.type === 'agari' && match.roundResult.agari ? (
                <>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-[#e0b868]" />
                    <h3 className="text-base font-bold text-[#e0b868] tabular-nums">
                      {match.players[match.roundResult.agari.winnerSeat].name} の
                      {match.roundResult.agari.loserSeat === null ? 'ツモ' : 'ロン'}和了（
                      {match.roundResult.agari.scoreResult.rankName}{' '}
                      {match.roundResult.agari.scoreResult.points.toLocaleString()}点）
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 bg-[#14161a] p-2.5 border border-[#323640]">
                    <div className="flex flex-wrap gap-0.5">
                      {match.players[match.roundResult.agari.winnerSeat].hand.map((t) => (
                        <MahjongTile key={t.uid} tile={t} size="xs" />
                      ))}
                      <MahjongTile
                        tile={match.roundResult.agari.winningTile}
                        size="xs"
                        isTsumo
                      />
                    </div>
                    <MeldStrip
                      melds={match.players[match.roundResult.agari.winnerSeat].melds}
                      size="xs"
                    />
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {match.roundResult.agari.scoreResult.yaku.map((y, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 bg-[#22252b] border border-[#363a44] text-xs font-bold text-[#f7f5eb] tabular-nums"
                      >
                        {y.name} ({y.han}翻)
                      </span>
                    ))}
                  </div>

                  {match.players[match.roundResult.agari.winnerSeat].isRiichi &&
                    (match.uraDoraIndicators?.length ?? 0) > 0 && (
                      <div className="bg-[#14161a] border border-[#323640] p-2 flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold text-amber-300">
                          裏ドラ表示牌:
                        </span>
                        {match.uraDoraIndicators
                          .slice(0, activeDoraIndicators.length)
                          .map((ind, idx) => (
                            <div key={`${ind.uid}-${idx}`} className="flex items-center gap-1">
                              <MahjongTile tile={ind} size="xxs" isDora />
                              <span className="text-[10px] text-stone-300">
                                ({ind.isGlass ? '透' : '黒'})
                              </span>
                            </div>
                          ))}
                      </div>
                    )}
                </>
              ) : (
                <div className="text-[#e0b868] font-bold text-base">
                  流局（荒牌平局）
                </div>
              )}

              {/* 黒牌オープン */}
              <div className="bg-[#14161a] border border-[#323640] p-2.5 space-y-1.5">
                <p className="text-[11px] font-bold text-[#e0b868]">
                  黒牌オープン（金枠が非公開だった黒牌）
                </p>
                {[shimoSeat, toimenSeat, kamiSeat].map((seat) => {
                  const opp = match.players[seat];
                  return (
                    <div key={seat} className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-bold text-[#9ca3af] w-24 shrink-0">
                        {opp.name}
                        {opp.deceptiveOrder ? ' (ブラフ)' : ''}:
                      </span>
                      <div className="flex flex-wrap gap-0.5">
                        {opp.hand.map((t) => (
                          <div
                            key={t.uid}
                            className={!t.isGlass ? 'ring-1 ring-[#e0b868]' : ''}
                          >
                            <MahjongTile tile={t} size="xs" />
                          </div>
                        ))}
                      </div>
                      <MeldStrip melds={opp.melds} size="xs" />
                    </div>
                  );
                })}
              </div>

              {/* 点数移動 */}
              <div className="grid grid-cols-4 gap-2 tabular-nums">
                {match.players.map((p, idx) => {
                  const delta = match.roundResult!.pointDeltas[idx];
                  return (
                    <div
                      key={p.seat}
                      className="bg-[#22252b] border border-[#363a44] p-2 text-xs"
                    >
                      <p className="font-bold text-[#f7f5eb] truncate">{p.name}</p>
                      <p className="text-[#e0b868] font-bold">
                        {p.score.toLocaleString()}
                      </p>
                      <p
                        className={`font-bold ${
                          delta > 0
                            ? 'text-[#6ee7b7]'
                            : delta < 0
                            ? 'text-[#e06c6c]'
                            : 'text-[#9ca3af]'
                        }`}
                      >
                        {delta > 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString()}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2">
                {lastSavedPaifuId && onOpenPaifu && (
                  <button
                    type="button"
                    onClick={() => onOpenPaifu(lastSavedPaifuId)}
                    className="px-4 py-1.5 bg-[#22252b] hover:bg-[#2c3038] border border-[#3e434e] text-[#f7f5eb] font-bold text-xs flex items-center gap-1"
                  >
                    <History className="w-3.5 h-3.5" /> 牌譜を見る
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleNextRound}
                  className="px-5 py-1.5 bg-[#e0b868] hover:bg-[#ebc77e] text-[#1a1c20] font-bold text-xs"
                >
                  次の局へ
                </button>
              </div>
            </div>
          </div>
        )}

        {/* === 終局オーバーレイ === */}
        {match.phase === 'match_end' && (
          <div className="absolute inset-0 z-40 bg-black/80 flex items-center justify-center p-4">
            <div className="w-full max-w-xl bg-[#1a1c20] border-2 border-[#e0b868] p-5 space-y-4">
              <div className="flex items-center gap-2 text-[#e0b868] font-bold text-lg">
                <Trophy className="w-5 h-5" />
                <span>{matchLengthLabel} 終局 — 第{humanRank}位</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 tabular-nums">
                {sortedStandings.map((p, idx) => (
                  <div
                    key={p.seat}
                    className={`p-2.5 border ${
                      p.seat === mySeat
                        ? 'bg-[#1e5631]/40 border-[#e0b868]'
                        : 'bg-[#22252b] border-[#363a44]'
                    }`}
                  >
                    <p className="text-xs text-[#e0b868] font-bold">#{idx + 1}</p>
                    <p className="text-sm font-bold text-[#f7f5eb]">{p.name}</p>
                    <p className="text-sm font-bold text-[#e0b868]">
                      {p.score.toLocaleString()}点
                    </p>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={handleRequestLobbyReturn}
                  className="px-4 py-2 bg-[#22252b] hover:bg-[#2c3038] border border-[#3e434e] text-[#f7f5eb] font-bold text-xs"
                >
                  ロビーへ
                </button>
                {!onlineRoom && (
                  <button
                    type="button"
                    onClick={handleRestartMatch}
                    className="px-5 py-2 bg-[#e0b868] hover:bg-[#ebc77e] text-[#1a1c20] font-bold text-xs"
                  >
                    もう一戦打つ
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
      <YakuListModal open={yakuListOpen} onClose={() => setYakuListOpen(false)} />
    </div>
  );
};
