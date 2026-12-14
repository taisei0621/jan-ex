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
  Maximize2,
  Minimize2,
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
  executeWashizuDiscard,
  getWashizuPlayerWaits,
  getWashizuSeatWindLabel,
  initWashizuMatch,
  Meld,
  proceedWashizuNextRound,
  SeatIndex,
  WashizuMatchState,
  WashizuPlayerState,
} from '@/engine/washizuMatchEngine';
import { MahjongTile } from './MahjongTile';
import { LeaderboardPanel } from './LeaderboardPanel';
import { PlayerStatsPanel } from './PlayerStatsPanel';
import { PaifuViewer } from './PaifuViewer';
import {
  clearPaifuRecords,
  createPaifuSnapshot,
  describePaifuTransition,
  loadPaifuRecords,
  PaifuRoundRecord,
  PaifuStep,
  savePaifuRecord,
} from '@/lib/paifu';
import {
  INITIAL_PLAYER_STATS,
  loadPlayerStats,
  resetPlayerStats,
  savePlayerStats,
  WashizuPlayerStats,
} from '@/lib/playerStats';

function toVisibleOpponentTile(tile: WashizuPlayerState['hand'][number]) {
  return tile.isGlass ? tile : { ...tile, isBack: true };
}

/**
 * 牌を指定角度で回転させてレイアウト枠内にきっちり収めるラッパー
 */
const RotatedTile: React.FC<{
  tile: Parameters<typeof MahjongTile>[0]['tile'];
  angle: 0 | 90 | 180 | -90;
  isRiichiDeclare?: boolean;
  isLatest?: boolean;
}> = ({ tile, angle, isRiichiDeclare = false, isLatest = false }) => {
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

  return (
    <div
      className={`flex items-center justify-center shrink-0 ${
        isSideways ? 'w-10 h-7' : 'w-7 h-10'
      } ${isLatest ? 'ring-2 ring-amber-400 rounded-[4px]' : ''}`}
    >
      <div className={rotClass}>
        <MahjongTile tile={tile} size="xs" />
      </div>
    </div>
  );
};

/**
 * 雀魂準拠の4方向「河（捨て牌）」
 */
const RiverGrid: React.FC<{
  discards: WashizuPlayerState['discards'];
  lastDiscardUid?: string;
  label: string;
  seatPosition: 'bottom' | 'top' | 'left' | 'right';
}> = ({ discards, lastDiscardUid, label, seatPosition }) => {
  const rows: WashizuPlayerState['discards'][] = [];
  for (let i = 0; i < discards.length; i += 6) {
    rows.push(discards.slice(i, i + 6));
  }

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
        className={`bg-black/15 border border-emerald-900/40 rounded p-1.5 flex items-center justify-center text-[10px] text-emerald-100/50 ${
          isVertical ? 'h-[182px] w-[134px]' : 'h-[130px] w-full'
        }`}
      >
        {label}
      </div>
    );
  }

  if (isVertical) {
    return (
      <div
        className={`bg-black/15 border border-emerald-900/40 rounded p-1.5 h-[182px] w-[134px] flex gap-0.5 overflow-hidden ${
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
      className={`bg-black/15 border border-emerald-900/40 rounded p-1.5 h-[130px] w-full flex gap-0.5 overflow-hidden ${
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
const MeldStrip: React.FC<{ melds: Meld[]; size?: 'xs' | 'sm' }> = ({
  melds,
  size = 'xs',
}) => {
  if (melds.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {melds.map((m, idx) => (
        <div
          key={`${m.calledTileUid}-${idx}`}
          className="flex items-center gap-0.5 bg-black/25 border border-emerald-900/50 rounded p-0.5"
        >
          {m.tiles.map((t) => (
            <MahjongTile
              key={t.uid}
              tile={t}
              size={size}
              isYoko={t.uid === m.calledTileUid}
            />
          ))}
        </div>
      ))}
    </div>
  );
};

export const WashizuMatchGame: React.FC = () => {
  const [match, setMatch] = useState<WashizuMatchState | null>(null);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [riichiArmed, setRiichiArmed] = useState(false);
  const [oneClickDiscard, setOneClickDiscard] = useState(true);
  const [cpuDelayMs, setCpuDelayMs] = useState<1100 | 550>(1100);
  const [chiPickerOpen, setChiPickerOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const tableWrapperRef = useRef<HTMLDivElement | null>(null);
  const [callBanner, setCallBanner] = useState<{
    playerName: string;
    actionLabel: string;
    tileName?: string;
    kind: 'riichi' | 'pon' | 'chi' | 'kan';
  } | null>(null);
  const [playerStats, setPlayerStats] = useState<WashizuPlayerStats>(INITIAL_PLAYER_STATS);
  const [paifuRecords, setPaifuRecords] = useState<PaifuRoundRecord[]>([]);
  const [activePaifu, setActivePaifu] = useState<PaifuRoundRecord | null>(null);
  const lastRecordedRoundRef = useRef<string | null>(null);
  const lastRecordedMatchRef = useRef<string | null>(null);
  const lastSavedPaifuKeyRef = useRef<string | null>(null);
  const currentRoundStepsRef = useRef<PaifuStep[]>([]);
  const prevMatchRef = useRef<WashizuMatchState | null>(null);

  useEffect(() => {
    setPlayerStats(loadPlayerStats());
    setPaifuRecords(loadPaifuRecords());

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
        // ブラウザがネイティブ全画面を拒否してもCSS全画面(fixed inset-0)で表示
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

  // 立直・鳴き（ポン/チー/カン）発生時に分かりやすい通知バナーを表示 ＋ 牌譜自動記録
  useEffect(() => {
    const prev = prevMatchRef.current;
    prevMatchRef.current = match;
    if (!match) {
      currentRoundStepsRef.current = [];
      return;
    }

    const isNewRound =
      !prev || prev.kyoku !== match.kyoku || prev.honba !== match.honba;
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
      const paifuKey = `${match.kyoku}-${match.honba}-${match.turnCount}-${match.roundResult.type}`;
      if (lastSavedPaifuKeyRef.current !== paifuKey) {
        lastSavedPaifuKeyRef.current = paifuKey;
        const endLabel = describePaifuTransition(prev, match);
        const rec: PaifuRoundRecord = {
          id: `paifu-${Date.now()}-${match.kyoku}-${match.honba}`,
          title: `東${match.kyoku}局 ${match.honba}本場 — ${endLabel}`,
          createdAt: new Date().toISOString(),
          steps: [...currentRoundStepsRef.current],
        };
        setPaifuRecords(savePaifuRecord(rec));
      }
    }

    if (!prev || prev.kyoku !== match.kyoku || prev.honba !== match.honba) {
      setCallBanner(null);
      return;
    }

    for (let s = 0 as SeatIndex; s < 4; s = (s + 1) as SeatIndex) {
      if (!prev.players[s].isRiichi && match.players[s].isRiichi) {
        setCallBanner({
          playerName: match.players[s].name,
          actionLabel: '立直！',
          kind: 'riichi',
        });
        return;
      }
      if (match.players[s].melds.length > prev.players[s].melds.length) {
        const latest = match.players[s].melds[match.players[s].melds.length - 1];
        const actionLabel =
          latest.type === 'pon'
            ? 'ポン！'
            : latest.type === 'chi'
            ? 'チー！'
            : 'カン！';
        setCallBanner({
          playerName: match.players[s].name,
          actionLabel,
          tileName: TILE_NAMES[latest.tiles[0].typeId],
          kind: latest.type === 'daiminkan' ? 'kan' : latest.type,
        });
        return;
      }
    }
  }, [match]);

  useEffect(() => {
    if (!callBanner) return;
    const t = setTimeout(() => setCallBanner(null), 2000);
    return () => clearTimeout(t);
  }, [callBanner]);

  const doraTileId = useMemo(
    () => (match ? getDoraFromIndicator(match.doraIndicator) : 0),
    [match]
  );

  // CPU 自動進行
  useEffect(() => {
    if (!match || match.phase !== 'cpu_thinking') return;
    if (match.currentTurnSeat === 0) return;

    const timer = setTimeout(() => {
      setMatch((prev) => {
        if (!prev || prev.phase !== 'cpu_thinking') return prev;
        const curSeat = prev.currentTurnSeat;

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
        return executeWashizuDiscard(prev, curSeat, discardUid, shouldRiichi);
      });
    }, cpuDelayMs);

    return () => clearTimeout(timer);
  }, [match, cpuDelayMs]);

  // 局終了・終局時の戦績自動記録（二重計上防止）
  useEffect(() => {
    if (!match) return;

    if (match.phase === 'round_end' && match.roundResult) {
      const roundKey = `${match.kyoku}-${match.honba}-${match.turnCount}-${match.roundResult.type}`;
      if (lastRecordedRoundRef.current !== roundKey) {
        lastRecordedRoundRef.current = roundKey;
        const human = match.players[0];
        const rr = match.roundResult;

        setPlayerStats((prev) => {
          const next: WashizuPlayerStats = {
            ...prev,
            roundsPlayed: prev.roundsPlayed + 1,
            riichiRounds: prev.riichiRounds + (human.isRiichi ? 1 : 0),
            meldRounds: prev.meldRounds + (human.melds.length > 0 ? 1 : 0),
          };
          if (rr.type === 'agari' && rr.agari) {
            if (rr.agari.winnerSeat === 0) {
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
            } else if (rr.agari.loserSeat === 0) {
              next.dealIns += 1;
            }
          }
          savePlayerStats(next);
          return next;
        });
      }
    }

    if (match.phase === 'match_end') {
      const matchKey = `end-${match.kyoku}-${match.turnCount}-${match.players[0].score}`;
      if (lastRecordedMatchRef.current !== matchKey) {
        lastRecordedMatchRef.current = matchKey;
        const sorted = [...match.players].sort((a, b) => b.score - a.score);
        const rankIdx = sorted.findIndex((p) => p.seat === 0);
        if (rankIdx >= 0 && rankIdx < 4) {
          setPlayerStats((prev) => {
            const nextPlacements: [number, number, number, number] = [
              ...prev.placements,
            ];
            nextPlacements[rankIdx] += 1;
            const next: WashizuPlayerStats = {
              ...prev,
              matchesPlayed: prev.matchesPlayed + 1,
              placements: nextPlacements,
            };
            savePlayerStats(next);
            return next;
          });
        }
      }
    }
  }, [match]);

  // 自分のツモ和了判定
  const humanTsumoWin: ScoreResult | null = useMemo(() => {
    if (
      !match ||
      match.phase !== 'player_action' ||
      match.currentTurnSeat !== 0 ||
      !match.currentTsumo
    ) {
      return null;
    }
    return evaluateWashizuWin(match, 0, match.currentTsumo, true);
  }, [match]);

  // 立直中は上がり牌以外を自動でツモ切りする
  useEffect(() => {
    if (
      !match ||
      match.phase !== 'player_action' ||
      match.currentTurnSeat !== 0 ||
      !match.players[0].isRiichi ||
      !match.currentTsumo ||
      humanTsumoWin
    ) {
      return;
    }

    const timer = setTimeout(() => {
      setMatch((prev) => {
        if (
          !prev ||
          prev.phase !== 'player_action' ||
          prev.currentTurnSeat !== 0 ||
          !prev.players[0].isRiichi ||
          !prev.currentTsumo
        ) {
          return prev;
        }
        return executeWashizuDiscard(prev, 0, prev.currentTsumo.uid, false);
      });
    }, 420);

    return () => clearTimeout(timer);
  }, [match, humanTsumoWin]);

  // 自分の待ち牌プレビュー
  const waitPreview: { label: string; waits: TileTypeId[] } = useMemo(() => {
    if (!match) return { label: '現在の待ち', waits: [] };
    const human = match.players[0];

    if (
      match.phase === 'player_action' &&
      match.currentTurnSeat === 0 &&
      selectedUid
    ) {
      const allTiles = match.currentTsumo
        ? [...human.hand, match.currentTsumo]
        : [...human.hand];
      const rem = allTiles.filter((t) => t.uid !== selectedUid);
      const picked = allTiles.find((t) => t.uid === selectedUid);
      if (picked && rem.length === 13 - human.melds.length * 3) {
        return {
          label: `「${TILE_NAMES[picked.typeId]}」切り`,
          waits: getWashizuPlayerWaits(rem, human.melds.length),
        };
      }
    }

    return {
      label: '現在の待ち',
      waits: getWashizuPlayerWaits(human.hand, human.melds.length),
    };
  }, [match, selectedUid]);

  const canDeclareRiichiNow = useMemo(() => {
    if (
      !match ||
      match.phase !== 'player_action' ||
      match.currentTurnSeat !== 0 ||
      !match.currentTsumo
    ) {
      return false;
    }
    const human = match.players[0];
    if (human.melds.length > 0 || human.isRiichi || human.score < 1000) return false;
    const all14 = [...human.hand, match.currentTsumo];
    return all14.some((c) => {
      const rem13 = all14.filter((t) => t.uid !== c.uid);
      return getWashizuPlayerWaits(rem13, 0).length > 0;
    });
  }, [match]);

  const handleRestartMatch = useCallback(() => {
    setMatch(initWashizuMatch());
    setSelectedUid(null);
    setRiichiArmed(false);
    setChiPickerOpen(false);
  }, []);

  const handleDiscardTile = (uid: string) => {
    if (!match || match.phase !== 'player_action' || match.currentTurnSeat !== 0) return;
    const human = match.players[0];
    if (human.isRiichi && match.currentTsumo && uid !== match.currentTsumo.uid) return;

    setMatch((prev) =>
      prev ? executeWashizuDiscard(prev, 0, uid, riichiArmed) : prev
    );
    setSelectedUid(null);
    setRiichiArmed(false);
  };

  const handleTileClick = (uid: string) => {
    if (!match || match.phase !== 'player_action' || match.currentTurnSeat !== 0) return;
    const human = match.players[0];
    if (human.isRiichi) return; // 立直中は自動ツモ切り（アガリ時はツモボタン）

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

  const handleHumanTsumo = () => {
    if (!match || !humanTsumoWin || !match.currentTsumo) return;
    confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
    setMatch(applyWashizuAgari(match, 0, null, match.currentTsumo, humanTsumoWin));
  };

  const handleHumanRon = () => {
    if (
      !match ||
      match.phase !== 'call_prompt' ||
      !match.humanCalls?.canRon ||
      !match.lastDiscard
    ) {
      return;
    }
    confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
    setChiPickerOpen(false);
    setMatch(
      applyWashizuAgari(
        match,
        0,
        match.lastDiscard.seat,
        match.lastDiscard.tile,
        match.humanCalls.canRon
      )
    );
  };

  const handleHumanPon = () => {
    if (!match || match.phase !== 'call_prompt' || !match.humanCalls?.canPon) return;
    setChiPickerOpen(false);
    setMatch(executeCall(match, 0, 'pon'));
  };

  const handleHumanKan = () => {
    if (!match || match.phase !== 'call_prompt' || !match.humanCalls?.canDaiminkan) return;
    setChiPickerOpen(false);
    setMatch(executeCall(match, 0, 'daiminkan'));
  };

  const handleHumanChi = (opt: ChiOption) => {
    if (!match || match.phase !== 'call_prompt') return;
    setChiPickerOpen(false);
    setMatch(executeCall(match, 0, 'chi', opt));
  };

  const handleSkipCall = () => {
    if (!match || match.phase !== 'call_prompt' || !match.lastDiscard) return;
    setChiPickerOpen(false);
    const nextSeat = ((match.lastDiscard.seat + 1) % 4) as SeatIndex;
    setMatch(advanceWashizuDraw(match, nextSeat));
  };

  const handleNextRound = () => {
    if (!match) return;
    setSelectedUid(null);
    setRiichiArmed(false);
    setChiPickerOpen(false);
    setMatch(proceedWashizuNextRound(match));
  };

  if (activePaifu) {
    return (
      <PaifuViewer record={activePaifu} onClose={() => setActivePaifu(null)} />
    );
  }

  if (!match) {
    return (
      <div className="space-y-4">
        <div className="mahjong-table-bg border-[6px] border-[#6b4423] rounded-xl p-6 sm:p-10 shadow-lg text-center text-white space-y-5">
          <div className="space-y-2 max-w-lg mx-auto">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
              透明牌麻雀　4人東風戦
            </h2>
            <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
              全136枚のうち4枚に3枚が透明ガラス牌、1枚だけが非公開の黒牌。
              <br className="hidden sm:inline" />
              透けて見える相手の手牌と河を読み切り、東風戦（25,000点持ち）を制しましょう。
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-2 text-[11px] text-emerald-100">
            <span className="px-2.5 py-1 rounded bg-black/25 border border-emerald-900/60">
              ポン・チー・カン対応
            </span>
            <span className="px-2.5 py-1 rounded bg-black/25 border border-emerald-900/60">
              立直中 自動ツモ切り
            </span>
            <span className="px-2.5 py-1 rounded bg-black/25 border border-emerald-900/60">
              牌譜リプレイ（全オープン可）
            </span>
          </div>

          <div>
            <button
              type="button"
              onClick={handleRestartMatch}
              className="px-8 py-3 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-base shadow-md inline-flex items-center gap-2 transition"
            >
              <Play className="w-5 h-5 fill-current" />
              対局開始
            </button>
          </div>
        </div>

        {/* 過去の牌譜一覧 */}
        <section className="bg-white border border-stone-300 rounded-lg p-4 space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[#146c3f]" />
              <h3 className="text-sm font-bold text-slate-900">
                過去の牌譜（直近{paifuRecords.length}局）
              </h3>
            </div>
            {paifuRecords.length > 0 && (
              <button
                type="button"
                onClick={() => setPaifuRecords(clearPaifuRecords())}
                className="text-[11px] text-stone-500 hover:text-stone-800 underline"
              >
                履歴削除
              </button>
            )}
          </div>
          {paifuRecords.length === 0 ? (
            <p className="text-xs text-stone-500">
              まだ牌譜がありません。1局打つと自動で保存され、CPUの手牌を全オープンして振り返ることができます。
            </p>
          ) : (
            <div className="space-y-1.5">
              {paifuRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 bg-stone-50 border border-stone-200 rounded px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-slate-900">{rec.title}</span>
                    <span className="text-[11px] text-stone-500 ml-2">
                      ({rec.steps.length}手)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActivePaifu(rec)}
                    className="px-3 py-1 rounded bg-[#146c3f] hover:bg-[#0f5430] text-white font-bold text-xs transition"
                  >
                    牌譜を見る
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <PlayerStatsPanel
          stats={playerStats}
          onReset={() => setPlayerStats(resetPlayerStats())}
        />

        <LeaderboardPanel ruleId="washizu" ruleName="透明牌麻雀" scoreUnit="点" />
      </div>
    );
  }

  const human = match.players[0];
  const shimo = match.players[1]; // 右
  const toimen = match.players[2]; // 上
  const kami = match.players[3]; // 左
  const remainingDraws = Math.max(0, match.deadWallEndIndex - match.wallIndex);
  const lastDiscardUid = match.lastDiscard?.tile.uid;

  const sortedStandings = [...match.players].sort((a, b) => b.score - a.score);
  const humanRank = sortedStandings.findIndex((p) => p.seat === 0) + 1;

  return (
    <div
      ref={tableWrapperRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 overflow-y-auto bg-[#edf1ee] p-2 sm:p-4 space-y-3'
          : 'space-y-4'
      }
    >
      {/* 上部コントロールバー（明るい白カード） */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-stone-300 rounded-lg px-4 py-2.5 shadow-sm">
        <div className="flex items-center gap-3 text-xs">
          <span className="px-2.5 py-1 rounded bg-[#146c3f] text-white font-bold">
            東{match.kyoku}局 {match.honba}本場
          </span>
          <span className="text-stone-600 hidden sm:inline">
            ガラス牌(3/4)は公開・黒牌(1/4)のみ「？」で非公開
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="px-2.5 py-1 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-700 text-xs font-bold flex items-center gap-1 transition"
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="w-3.5 h-3.5" /> 全画面を解除
              </>
            ) : (
              <>
                <Maximize2 className="w-3.5 h-3.5" /> 全画面
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => setCpuDelayMs((d) => (d === 1100 ? 550 : 1100))}
            className="px-2.5 py-1 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-700 text-xs font-bold transition"
          >
            CPU速度: {cpuDelayMs === 1100 ? 'ゆっくり' : '速い'}
          </button>
          <label className="flex items-center gap-1.5 text-xs text-stone-700 cursor-pointer select-none">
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
            onClick={() => setMatch(null)}
            className="px-3 py-1.5 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-700 text-xs font-bold transition"
          >
            ロビーへ
          </button>
          <button
            type="button"
            onClick={handleRestartMatch}
            className="px-3 py-1.5 rounded bg-stone-800 hover:bg-stone-700 text-white text-xs font-bold flex items-center gap-1 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            やり直す
          </button>
        </div>
      </div>

      {/* === 木枠＋緑ラシャの麻雀卓 === */}
      <div className="mahjong-table-bg border-[6px] border-[#6b4423] rounded-xl p-3 sm:p-4 shadow-lg space-y-3 text-white relative">
        {/* 立直・鳴き（ポン/チー/カン）通知バナー（absolute配置で上下ブレ防止） */}
        {callBanner && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
            <div
              className={`px-5 py-2 rounded-lg border-2 shadow-lg font-bold text-sm sm:text-base flex items-center gap-2 whitespace-nowrap ${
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
                <span className="text-xs bg-black/30 px-2 py-0.5 rounded">
                  {callBanner.tileName}
                </span>
              )}
            </div>
          </div>
        )}
        {/* 1. 対面（上辺）の手牌 */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-2 text-xs bg-[#10261b] px-3 py-1 rounded border border-emerald-900">
            <span className="font-bold text-amber-300">
              {getWashizuSeatWindLabel(2, match.dealerSeat)}
            </span>
            <span className="font-bold text-white">{toimen.name}</span>
            <span className="font-bold text-stone-200">
              {toimen.score.toLocaleString()}
            </span>
            {toimen.isRiichi && (
              <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[10px] font-bold">
                立直
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <div className="flex flex-row-reverse flex-wrap justify-center gap-0.5">
              {toimen.hand.map((t) => (
                <RotatedTile
                  key={t.uid}
                  tile={toVisibleOpponentTile(t)}
                  angle={180}
                />
              ))}
            </div>
            <MeldStrip melds={toimen.melds} size="xs" />
          </div>
        </div>

        {/* 2. 中央卓エリア */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          {/* 左端：上家（CPU 3）の手牌（外側=左向き） */}
          <div
            className={`lg:col-span-2 flex flex-col items-center gap-1.5 bg-black/20 rounded-lg p-2 border ${
              kami.isRiichi ? 'border-rose-500 ring-1 ring-rose-500/60' : 'border-emerald-900/50'
            }`}
          >
            <div className="flex flex-wrap items-center justify-center gap-1 text-[11px]">
              <span className="font-bold text-amber-300">
                {getWashizuSeatWindLabel(3, match.dealerSeat)}
              </span>
              <span className="font-bold text-white">{kami.name}</span>
              <span className="font-bold text-stone-200">
                {kami.score.toLocaleString()}
              </span>
              {kami.isRiichi && (
                <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[10px] font-bold">
                  立直
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-1 gap-0.5 justify-items-center">
              {kami.hand.map((t) => (
                <RotatedTile
                  key={t.uid}
                  tile={toVisibleOpponentTile(t)}
                  angle={90}
                />
              ))}
            </div>
            <MeldStrip melds={kami.melds} size="xs" />
          </div>

          {/* 中央：十字型の河 ＋ 卓コンパス */}
          <div className="lg:col-span-8 space-y-2">
            <div className="max-w-[196px] mx-auto">
              <RiverGrid
                discards={toimen.discards}
                lastDiscardUid={lastDiscardUid}
                label="対面の河"
                seatPosition="top"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <div className="sm:col-span-4 flex justify-end">
                <RiverGrid
                  discards={kami.discards}
                  lastDiscardUid={lastDiscardUid}
                  label="上家の河"
                  seatPosition="left"
                />
              </div>

              {/* 中央卓コンパス */}
              <div className="sm:col-span-4 bg-[#121e19] border-2 border-[#8c6b3f] rounded-lg p-2.5 text-center space-y-1.5">
                <div className="flex items-center justify-between text-[10px] text-stone-300 px-1">
                  <span className={match.currentTurnSeat === 2 ? 'text-amber-300 font-bold' : ''}>
                    対:{getWashizuSeatWindLabel(2, match.dealerSeat)} {toimen.score.toLocaleString()}
                  </span>
                  <span className="font-bold text-white">残 {remainingDraws}</span>
                </div>

                <div className="flex items-center justify-center gap-2 py-1 border-y border-stone-700">
                  <div>
                    <p className="text-xs font-bold text-amber-300">
                      東{match.kyoku}局 {match.honba}本場
                    </p>
                    <p className="text-[10px] text-stone-300">
                      ドラ: <strong className="text-white">{TILE_NAMES[doraTileId]}</strong>
                      {match.riichiSticks > 0 ? ` / 棒${match.riichiSticks}` : ''}
                    </p>
                  </div>
                  <MahjongTile tile={{ typeId: match.doraIndicator }} size="xs" isDora />
                </div>

                <div className="flex items-center justify-between text-[10px] text-stone-300 px-1">
                  <span className={match.currentTurnSeat === 3 ? 'text-amber-300 font-bold' : ''}>
                    上:{getWashizuSeatWindLabel(3, match.dealerSeat)}
                  </span>
                  <span className={match.currentTurnSeat === 0 ? 'text-amber-300 font-bold' : ''}>
                    自:{getWashizuSeatWindLabel(0, match.dealerSeat)} {human.score.toLocaleString()}
                  </span>
                  <span className={match.currentTurnSeat === 1 ? 'text-amber-300 font-bold' : ''}>
                    下:{getWashizuSeatWindLabel(1, match.dealerSeat)}
                  </span>
                </div>
              </div>

              <div className="sm:col-span-4 flex justify-start">
                <RiverGrid
                  discards={shimo.discards}
                  lastDiscardUid={lastDiscardUid}
                  label="下家の河"
                  seatPosition="right"
                />
              </div>
            </div>

            <div className="max-w-[196px] mx-auto">
              <RiverGrid
                discards={human.discards}
                lastDiscardUid={lastDiscardUid}
                label="あなたの河"
                seatPosition="bottom"
              />
            </div>
          </div>

          {/* 右端：下家（CPU 1）の手牌（外側=右向き） */}
          <div
            className={`lg:col-span-2 flex flex-col items-center gap-1.5 bg-black/20 rounded-lg p-2 border ${
              shimo.isRiichi ? 'border-rose-500 ring-1 ring-rose-500/60' : 'border-emerald-900/50'
            }`}
          >
            <div className="flex flex-wrap items-center justify-center gap-1 text-[11px]">
              <span className="font-bold text-amber-300">
                {getWashizuSeatWindLabel(1, match.dealerSeat)}
              </span>
              <span className="font-bold text-white">{shimo.name}</span>
              <span className="font-bold text-stone-200">
                {shimo.score.toLocaleString()}
              </span>
              {shimo.isRiichi && (
                <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[10px] font-bold">
                  立直
                </span>
              )}
            </div>
            <div className="flex flex-wrap lg:flex-col-reverse gap-0.5 justify-center items-center">
              {shimo.hand.map((t) => (
                <RotatedTile
                  key={t.uid}
                  tile={toVisibleOpponentTile(t)}
                  angle={-90}
                />
              ))}
            </div>
            <MeldStrip melds={shimo.melds} size="xs" />
          </div>
        </div>

        {/* 3. 固定高さアクション・ステータスバー（上下ブレ防止） */}
        <div className="min-h-[52px] bg-[#121e19] border border-emerald-900/80 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          {match.phase === 'call_prompt' && match.humanCalls && match.lastDiscard ? (
            <>
              <div className="flex items-center gap-2">
                <MahjongTile tile={match.lastDiscard.tile} size="xs" />
                <span className="text-xs font-bold text-amber-200">
                  {match.players[match.lastDiscard.seat].name} の「
                  {TILE_NAMES[match.lastDiscard.tile.typeId]}」
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {match.humanCalls.canRon && (
                  <button
                    type="button"
                    onClick={handleHumanRon}
                    className="px-4 py-1.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs sm:text-sm"
                  >
                    ロン ({match.humanCalls.canRon.rankName})
                  </button>
                )}
                {match.humanCalls.canPon && (
                  <button
                    type="button"
                    onClick={handleHumanPon}
                    className="px-3.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm"
                  >
                    ポン
                  </button>
                )}
                {match.humanCalls.chiOptions.length === 1 && (
                  <button
                    type="button"
                    onClick={() => handleHumanChi(match.humanCalls!.chiOptions[0])}
                    className="px-3.5 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs sm:text-sm"
                  >
                    チー
                  </button>
                )}
                {match.humanCalls.chiOptions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setChiPickerOpen((prev) => !prev)}
                    className="px-3.5 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs sm:text-sm"
                  >
                    チー ({match.humanCalls.chiOptions.length}通り)
                  </button>
                )}
                {match.humanCalls.canDaiminkan && (
                  <button
                    type="button"
                    onClick={handleHumanKan}
                    className="px-3.5 py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs sm:text-sm"
                  >
                    カン
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSkipCall}
                  className="px-3 py-1.5 rounded bg-stone-700 hover:bg-stone-600 text-stone-200 font-bold text-xs flex items-center gap-1"
                >
                  <SkipForward className="w-3.5 h-3.5" /> スルー
                </button>
              </div>
            </>
          ) : (
            <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-bold">
                  {getWashizuSeatWindLabel(0, match.dealerSeat)}家
                </span>
                <span className="font-bold text-white">
                  {human.name}：{human.score.toLocaleString()}点
                </span>
                {match.phase === 'player_action' && !human.isRiichi && (
                  <span className="text-amber-300 font-bold">
                    {match.currentTsumo ? 'あなたのツモ番' : '鳴き後：切る牌を選択'}
                  </span>
                )}
                {match.phase === 'cpu_thinking' && (
                  <span className="text-stone-300">
                    {match.players[match.currentTurnSeat].name} の番...
                  </span>
                )}
                {human.isRiichi && (
                  <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold">
                    立直中（自動ツモ切り）
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {canDeclareRiichiNow && (
                  <button
                    type="button"
                    onClick={() => setRiichiArmed((prev) => !prev)}
                    className={`px-3.5 py-1 rounded text-xs font-bold transition ${
                      riichiArmed
                        ? 'bg-rose-600 text-white ring-2 ring-amber-300'
                        : 'bg-rose-700 hover:bg-rose-600 text-white'
                    }`}
                  >
                    {riichiArmed ? '立直宣言中（切る牌を選択）' : '立直 (-1,000)'}
                  </button>
                )}
                {humanTsumoWin && match.phase === 'player_action' && (
                  <button
                    type="button"
                    onClick={handleHumanTsumo}
                    className="px-4 py-1 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs sm:text-sm shadow"
                  >
                    ツモ！({humanTsumoWin.rankName})
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {chiPickerOpen && match.phase === 'call_prompt' && match.humanCalls && (
          <div className="bg-[#121e19] border border-stone-600 rounded-lg p-2.5 flex flex-wrap items-center justify-center gap-3">
            <span className="text-xs font-bold text-stone-200">チーの組み合わせを選択:</span>
            {match.humanCalls.chiOptions.map((opt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleHumanChi(opt)}
                className="flex items-center gap-0.5 bg-stone-800 hover:bg-stone-700 border border-stone-500 rounded p-1 transition"
              >
                {opt.previewTileIds.map((tid, i) => (
                  <MahjongTile key={i} tile={{ typeId: tid }} size="xs" />
                ))}
              </button>
            ))}
          </div>
        )}

        {/* 4. 自分の手牌＆待ち牌バー（固定高さで上下ブレ防止） */}
        <div className="bg-black/25 border border-emerald-900/60 rounded-lg p-3 space-y-2.5">
          <div className="min-h-[40px] flex items-center gap-1.5 text-xs bg-black/25 border border-emerald-900/50 px-2.5 py-1 rounded">
            <Eye className="w-3.5 h-3.5 text-stone-300 shrink-0" />
            <span className="text-stone-200 font-bold shrink-0">{waitPreview.label}:</span>
            {waitPreview.waits.length === 0 ? (
              <span className="text-stone-400">ノーテン</span>
            ) : (
              <div className="flex flex-wrap items-center gap-1">
                {waitPreview.waits.map((tid) => (
                  <MahjongTile key={tid} tile={{ typeId: tid }} size="xs" />
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <div className="flex flex-wrap items-center justify-center gap-1">
              {human.hand.map((tile) => (
                <MahjongTile
                  key={tile.uid}
                  tile={tile}
                  size="md"
                  isDora={tile.typeId === doraTileId}
                  selected={selectedUid === tile.uid}
                  disabled={
                    match.phase !== 'player_action' ||
                    match.currentTurnSeat !== 0 ||
                    human.isRiichi
                  }
                  onClick={() => handleTileClick(tile.uid)}
                />
              ))}
              {match.currentTurnSeat === 0 && match.currentTsumo && (
                <MahjongTile
                  key={match.currentTsumo.uid}
                  tile={match.currentTsumo}
                  size="md"
                  isTsumo
                  isDora={match.currentTsumo.typeId === doraTileId}
                  selected={selectedUid === match.currentTsumo.uid}
                  disabled={match.phase !== 'player_action' || human.isRiichi}
                  onClick={() => handleTileClick(match.currentTsumo!.uid)}
                />
              )}
            </div>
            <MeldStrip melds={human.melds} size="sm" />
          </div>
        </div>

        {/* 局終了結果 */}
        {match.phase === 'round_end' && match.roundResult && (
          <div className="bg-[#121e19] border-2 border-amber-400 rounded-lg p-4 space-y-3">
            {match.roundResult.type === 'agari' && match.roundResult.agari ? (
              <>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-amber-400" />
                  <h3 className="text-base sm:text-lg font-bold text-amber-300">
                    {match.players[match.roundResult.agari.winnerSeat].name} の
                    {match.roundResult.agari.loserSeat === null ? 'ツモ' : 'ロン'}和了（
                    {match.roundResult.agari.scoreResult.rankName}{' '}
                    {match.roundResult.agari.scoreResult.points.toLocaleString()}点）
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2 bg-black/30 p-2.5 rounded">
                  <div className="flex flex-wrap gap-1">
                    {match.players[match.roundResult.agari.winnerSeat].hand.map((t) => (
                      <MahjongTile key={t.uid} tile={t} size="sm" />
                    ))}
                    <MahjongTile
                      tile={match.roundResult.agari.winningTile}
                      size="sm"
                      isTsumo
                    />
                  </div>
                  <MeldStrip
                    melds={match.players[match.roundResult.agari.winnerSeat].melds}
                    size="sm"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {match.roundResult.agari.scoreResult.yaku.map((y, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded bg-stone-800 border border-stone-600 text-xs font-bold text-stone-100"
                    >
                      {y.name} ({y.han}翻)
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <div className="text-amber-300 font-bold text-base">
                流局（荒牌平局）
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {match.players.map((p, idx) => {
                const delta = match.roundResult!.pointDeltas[idx];
                return (
                  <div
                    key={p.seat}
                    className="bg-black/30 border border-stone-700 rounded p-2 text-xs"
                  >
                    <p className="font-bold text-white">{p.name}</p>
                    <p className="text-amber-300 font-bold">
                      {p.score.toLocaleString()}点
                    </p>
                    <p
                      className={`font-bold ${
                        delta > 0
                          ? 'text-emerald-400'
                          : delta < 0
                          ? 'text-rose-400'
                          : 'text-stone-400'
                      }`}
                    >
                      {delta > 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString()}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* 全他家の黒牌オープン（局終了時の答え合わせ） */}
            <div className="bg-black/30 border border-stone-700 rounded p-3 space-y-2">
              <p className="text-xs font-bold text-amber-300">
                黒牌オープン（他家の手牌公開 ※金枠が隠されていた黒牌）
              </p>
              <div className="space-y-2">
                {([1, 2, 3] as SeatIndex[]).map((seat) => {
                  const opp = match.players[seat];
                  return (
                    <div key={seat} className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-bold text-stone-300 w-20 shrink-0">
                        {opp.name}:
                      </span>
                      <div className="flex flex-wrap gap-0.5">
                        {opp.hand.map((t) => (
                          <div
                            key={t.uid}
                            className={
                              !t.isGlass
                                ? 'ring-2 ring-amber-400 rounded-[4px]'
                                : ''
                            }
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
            </div>

            <div className="flex flex-wrap justify-end gap-2">
              {paifuRecords[0] && (
                <button
                  type="button"
                  onClick={() => setActivePaifu(paifuRecords[0])}
                  className="px-4 py-2 rounded bg-stone-700 hover:bg-stone-600 text-white font-bold text-sm flex items-center gap-1.5 transition"
                >
                  <History className="w-4 h-4" />
                  この局の牌譜を見る
                </button>
              )}
              <button
                type="button"
                onClick={handleNextRound}
                className="px-5 py-2 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm transition"
              >
                次の局へ
              </button>
            </div>
          </div>
        )}

        {/* 終局結果 */}
        {match.phase === 'match_end' && (
          <div className="bg-[#121e19] border-2 border-amber-400 rounded-lg p-5 space-y-4">
            <div className="flex items-center gap-2 text-amber-300 font-bold text-lg">
              <Trophy className="w-5 h-5" />
              <span>東風戦 終局 — あなたは第{humanRank}位</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              {sortedStandings.map((p, idx) => (
                <div
                  key={p.seat}
                  className={`rounded p-3 border ${
                    p.seat === 0
                      ? 'bg-emerald-950 border-amber-400'
                      : 'bg-black/30 border-stone-700'
                  }`}
                >
                  <p className="text-xs text-amber-300 font-bold">#{idx + 1}</p>
                  <p className="text-sm font-bold text-white">{p.name}</p>
                  <p className="text-base font-bold text-stone-100">
                    {p.score.toLocaleString()}点
                  </p>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={handleRestartMatch}
              className="px-5 py-2 rounded bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm transition"
            >
              もう一戦打つ
            </button>
          </div>
        )}
      </div>

      {/* プレイヤー戦績パネル */}
      <PlayerStatsPanel
        stats={playerStats}
        onReset={() => setPlayerStats(resetPlayerStats())}
      />

      {/* ランキング */}
      <LeaderboardPanel
        ruleId="washizu"
        ruleName="透明牌麻雀"
        scoreUnit="点"
        latestScore={
          match.phase === 'match_end'
            ? {
                score: Math.max(0, human.score),
                rankName: `東風戦 第${humanRank}位`,
                detailSummary: `最終持ち点 ${human.score.toLocaleString()}点（透明牌麻雀 CPU3人戦）`,
                turnsUsed: match.turnCount,
              }
            : null
        }
      />
    </div>
  );
};
