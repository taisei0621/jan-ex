'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import confetti from 'canvas-confetti';
import {
  RotateCcw,
  Sparkles,
  CheckCircle2,
  Trophy,
  Flame,
  Eye,
  SkipForward,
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

function toVisibleOpponentTile(tile: WashizuPlayerState['hand'][number]) {
  return tile.isGlass ? tile : { ...tile, isBack: true };
}

/**
 * 牌を指定角度で回転させてレイアウト枠内にきっちり収めるラッパー
 * 90度 / -90度 の場合は 40x28px (w-10 h-7) の横長枠に収める
 */
const RotatedTile: React.FC<{
  tile: Parameters<typeof MahjongTile>[0]['tile'];
  angle: 0 | 90 | 180 | -90;
  isRiichiDeclare?: boolean;
  isLatest?: boolean;
}> = ({ tile, angle, isRiichiDeclare = false, isLatest = false }) => {
  // リーチ宣言牌は河の進行方向に対して90度回転させる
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
 * 雀魂（ジャン玉）準拠の4方向「河（捨て牌）」
 * - bottom (自分): 1段目=上(中央側)→下、各段 左→右、0度
 * - top (対面): 1段目=下(中央側)→上、各段 右→左、180度
 * - left (上家): 1列目=右(中央側)→左、各列 上→下、90度(左向き)
 * - right (下家): 1列目=左(中央側)→右、各列 下→上、-90度(右向き)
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
        className={`bg-black/25 border border-emerald-800/40 rounded-xl p-1.5 flex items-center justify-center text-[10px] text-emerald-200/35 ${
          isVertical ? 'min-h-[176px] min-w-[48px]' : 'min-h-[48px] w-full'
        }`}
      >
        {label}
      </div>
    );
  }

  if (isVertical) {
    return (
      <div
        className={`bg-black/25 border border-emerald-800/40 rounded-xl p-1.5 min-h-[176px] flex gap-0.5 ${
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
      className={`bg-black/25 border border-emerald-800/40 rounded-xl p-1.5 min-h-[48px] flex gap-0.5 ${
        seatPosition === 'top' ? 'flex-col-reverse' : 'flex-col'
      }`}
    >
      {rows.map((row, rowIdx) => (
        <div
          key={rowIdx}
          className={`flex gap-0.5 ${
            seatPosition === 'top' ? 'flex-row-reverse justify-start' : 'flex-row justify-start'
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
          className="flex items-center gap-0.5 bg-black/40 border border-cyan-700/40 rounded-lg p-0.5"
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
  const [chiPickerOpen, setChiPickerOpen] = useState(false);

  useEffect(() => {
    setMatch(initWashizuMatch());
  }, []);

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
    }, 420);

    return () => clearTimeout(timer);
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
    if (human.isRiichi && match.currentTsumo && uid !== match.currentTsumo.uid) return;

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
    confetti({ particleCount: 110, spread: 75, origin: { y: 0.6 } });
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
    confetti({ particleCount: 110, spread: 75, origin: { y: 0.6 } });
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

  if (!match) return null;

  const human = match.players[0];
  const shimo = match.players[1]; // 右
  const toimen = match.players[2]; // 上
  const kami = match.players[3]; // 左
  const remainingDraws = Math.max(0, match.deadWallEndIndex - match.wallIndex);
  const lastDiscardUid = match.lastDiscard?.tile.uid;

  const sortedStandings = [...match.players].sort((a, b) => b.score - a.score);
  const humanRank = sortedStandings.findIndex((p) => p.seat === 0) + 1;

  return (
    <div className="space-y-4">
      {/* 上部コントロールバー */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-black/35 border border-cyan-800/50 rounded-2xl px-4 py-2.5">
        <div className="flex items-center gap-3 text-xs font-bold">
          <span className="px-2.5 py-1 rounded-lg bg-cyan-400/20 border border-cyan-400/40 text-cyan-200 font-black">
            透明牌麻雀 東{match.kyoku}局 {match.honba}本場
          </span>
          <span className="text-emerald-200/80 hidden sm:inline">
            ガラス牌(3/4)は全員公開・黒牌(1/4)のみ「？」で非公開
          </span>
        </div>

        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-emerald-200/80 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={oneClickDiscard}
              onChange={(e) => {
                setOneClickDiscard(e.target.checked);
                setSelectedUid(null);
              }}
              className="accent-cyan-400"
            />
            1クリック打牌
          </label>
          <button
            type="button"
            onClick={handleRestartMatch}
            className="px-3 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-black flex items-center gap-1 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            やり直す
          </button>
        </div>
      </div>

      {/* === 雀魂風 2D 対局卓 === */}
      <div className="mahjong-table-bg border-4 border-emerald-950/90 rounded-3xl p-3 sm:p-5 shadow-2xl space-y-3">
        {/* 1. 対面（上辺）の手牌 */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-2 text-xs bg-black/45 px-3 py-1 rounded-full border border-cyan-800/50">
            <span className="font-black text-amber-300">
              {getWashizuSeatWindLabel(2, match.dealerSeat)}
            </span>
            <span className="font-bold text-white">{toimen.name}</span>
            <span className="font-black text-cyan-200">
              {toimen.score.toLocaleString()}
            </span>
            {toimen.isRiichi && (
              <span className="px-1.5 py-0.2 rounded bg-rose-500 text-white text-[10px] font-black">
                立直
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <div className="flex flex-wrap justify-center gap-0.5">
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

        {/* 2. 中央卓エリア（上家・中央十字の河4つ＋コンパス・下家） */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          {/* 左端：上家（CPU 3）の手牌（外側=左向き） */}
          <div className="lg:col-span-2 flex flex-col items-center gap-1.5 bg-black/25 border border-cyan-900/40 rounded-2xl p-2">
            <div className="flex items-center gap-1.5 text-[11px]">
              <span className="font-black text-amber-300">
                {getWashizuSeatWindLabel(3, match.dealerSeat)}
              </span>
              <span className="font-bold text-white">{kami.name}</span>
              <span className="font-black text-cyan-200">
                {kami.score.toLocaleString()}
              </span>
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
            {/* 対面の河（中央上） */}
            <div className="max-w-[196px] mx-auto">
              <RiverGrid
                discards={toimen.discards}
                lastDiscardUid={lastDiscardUid}
                label="対面の河"
                seatPosition="top"
              />
            </div>

            {/* 中段：左(上家の河) ─ 中央(卓コンパス) ─ 右(下家の河) */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <div className="sm:col-span-4 flex justify-end">
                <RiverGrid
                  discards={kami.discards}
                  lastDiscardUid={lastDiscardUid}
                  label="上家の河"
                  seatPosition="left"
                />
              </div>

              {/* 雀魂風・中央卓コンパス */}
              <div className="sm:col-span-4 bg-slate-950/90 border-2 border-amber-500/50 rounded-2xl p-2.5 text-center space-y-1.5 shadow-inner">
                <div className="flex items-center justify-between text-[10px] text-cyan-200 px-1">
                  <span className={match.currentTurnSeat === 2 ? 'text-amber-300 font-black' : ''}>
                    対:{getWashizuSeatWindLabel(2, match.dealerSeat)} {toimen.score.toLocaleString()}
                  </span>
                  <span className="font-black text-white">残 {remainingDraws}</span>
                </div>

                <div className="flex items-center justify-center gap-2 py-1 border-y border-emerald-800/60">
                  <div>
                    <p className="text-xs font-black text-amber-300">
                      東{match.kyoku}局 {match.honba}本場
                    </p>
                    <p className="text-[10px] text-emerald-200/80">
                      ドラ: <strong className="text-white">{TILE_NAMES[doraTileId]}</strong>
                      {match.riichiSticks > 0 ? ` / 棒${match.riichiSticks}` : ''}
                    </p>
                  </div>
                  <MahjongTile tile={{ typeId: match.doraIndicator }} size="xs" isDora />
                </div>

                <div className="flex items-center justify-between text-[10px] text-cyan-200 px-1">
                  <span className={match.currentTurnSeat === 3 ? 'text-amber-300 font-black' : ''}>
                    上:{getWashizuSeatWindLabel(3, match.dealerSeat)}
                  </span>
                  <span className={match.currentTurnSeat === 0 ? 'text-amber-300 font-black' : ''}>
                    自:{getWashizuSeatWindLabel(0, match.dealerSeat)} {human.score.toLocaleString()}
                  </span>
                  <span className={match.currentTurnSeat === 1 ? 'text-amber-300 font-black' : ''}>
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

            {/* 自分の河（中央下） */}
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
          <div className="lg:col-span-2 flex flex-col items-center gap-1.5 bg-black/25 border border-cyan-900/40 rounded-2xl p-2">
            <div className="flex items-center gap-1.5 text-[11px]">
              <span className="font-black text-amber-300">
                {getWashizuSeatWindLabel(1, match.dealerSeat)}
              </span>
              <span className="font-bold text-white">{shimo.name}</span>
              <span className="font-black text-cyan-200">
                {shimo.score.toLocaleString()}
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-1 gap-0.5 justify-items-center">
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

        {/* 3. 雀魂風 フローティング・アクションバー（ロン・ツモ・ポン・チー・カン・リーチ） */}
        {match.phase === 'call_prompt' && match.humanCalls && match.lastDiscard && (
          <div className="bg-slate-950/95 border-2 border-amber-400 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl">
            <div className="flex items-center gap-2.5">
              <MahjongTile tile={match.lastDiscard.tile} size="sm" />
              <span className="text-xs sm:text-sm font-black text-white">
                {match.players[match.lastDiscard.seat].name} の「
                {TILE_NAMES[match.lastDiscard.tile.typeId]}」にアクション可能
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {match.humanCalls.canRon && (
                <button
                  type="button"
                  onClick={handleHumanRon}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 hover:from-rose-400 hover:to-amber-400 text-white font-black text-sm shadow-lg"
                >
                  ロン！({match.humanCalls.canRon.rankName})
                </button>
              )}
              {match.humanCalls.canPon && (
                <button
                  type="button"
                  onClick={handleHumanPon}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm shadow"
                >
                  ポン
                </button>
              )}
              {match.humanCalls.chiOptions.length === 1 && (
                <button
                  type="button"
                  onClick={() => handleHumanChi(match.humanCalls!.chiOptions[0])}
                  className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-sm shadow"
                >
                  チー
                </button>
              )}
              {match.humanCalls.chiOptions.length > 1 && (
                <button
                  type="button"
                  onClick={() => setChiPickerOpen((prev) => !prev)}
                  className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-sm shadow"
                >
                  チー ({match.humanCalls.chiOptions.length}通り)
                </button>
              )}
              {match.humanCalls.canDaiminkan && (
                <button
                  type="button"
                  onClick={handleHumanKan}
                  className="px-4 py-2 rounded-xl bg-violet-500 hover:bg-violet-400 text-white font-black text-sm shadow"
                >
                  カン
                </button>
              )}
              <button
                type="button"
                onClick={handleSkipCall}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-1"
              >
                <SkipForward className="w-3.5 h-3.5" /> スルー
              </button>
            </div>
          </div>
        )}

        {/* チーの組み合わせ選択（複数ある場合） */}
        {chiPickerOpen && match.phase === 'call_prompt' && match.humanCalls && (
          <div className="bg-black/75 border border-cyan-400/50 rounded-xl p-3 flex flex-wrap items-center justify-center gap-3">
            <span className="text-xs font-bold text-cyan-200">チーの組み合わせを選択:</span>
            {match.humanCalls.chiOptions.map((opt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => handleHumanChi(opt)}
                className="flex items-center gap-0.5 bg-slate-900 hover:bg-cyan-950 border border-cyan-500/60 rounded-lg p-1.5 transition"
              >
                {opt.previewTileIds.map((tid, i) => (
                  <MahjongTile key={i} tile={{ typeId: tid }} size="xs" />
                ))}
              </button>
            ))}
          </div>
        )}

        {/* 4. 自分の手牌＆待ち牌バー（最下部） */}
        <div className="bg-black/40 border border-cyan-800/50 rounded-2xl p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-black">
                {getWashizuSeatWindLabel(0, match.dealerSeat)}家
              </span>
              <span className="font-black text-white">
                あなた：{human.score.toLocaleString()}点
              </span>
              {match.phase === 'player_action' && (
                <span className="text-amber-300 font-bold animate-pulse">
                  {match.currentTsumo ? 'あなたのツモ番' : '鳴き後：切る牌を選択'}
                </span>
              )}
              {waitPreview.waits.length > 0 && (
                <div className="flex items-center gap-1 bg-cyan-950/70 border border-cyan-700/50 px-2 py-0.5 rounded-lg">
                  <Eye className="w-3.5 h-3.5 text-cyan-300" />
                  <span className="text-cyan-200 font-bold">{waitPreview.label}:</span>
                  {waitPreview.waits.map((tid) => (
                    <MahjongTile key={tid} tile={{ typeId: tid }} size="xs" />
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {canDeclareRiichiNow && (
                <button
                  type="button"
                  onClick={() => setRiichiArmed((prev) => !prev)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-black transition ${
                    riichiArmed
                      ? 'bg-rose-500 text-white ring-2 ring-amber-300'
                      : 'bg-rose-500/25 hover:bg-rose-500/45 border border-rose-400 text-rose-100'
                  }`}
                >
                  {riichiArmed ? 'リーチ宣言中（切る牌を選択）' : 'リーチ (-1,000)'}
                </button>
              )}
              {humanTsumoWin && match.phase === 'player_action' && (
                <button
                  type="button"
                  onClick={handleHumanTsumo}
                  className="px-5 py-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-black text-sm shadow-lg animate-bounce flex items-center gap-1"
                >
                  <Sparkles className="w-4 h-4" />
                  ツモ！({humanTsumoWin.rankName})
                </button>
              )}
            </div>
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
                  disabled={match.phase !== 'player_action'}
                  onClick={() => handleTileClick(match.currentTsumo!.uid)}
                />
              )}
            </div>
            <MeldStrip melds={human.melds} size="sm" />
          </div>
        </div>

        {/* 局終了結果 */}
        {match.phase === 'round_end' && match.roundResult && (
          <div className="bg-gradient-to-br from-slate-900/95 via-cyan-950/80 to-slate-900/95 border-2 border-cyan-400 rounded-2xl p-5 space-y-4">
            {match.roundResult.type === 'agari' && match.roundResult.agari ? (
              <>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-6 h-6 text-cyan-400" />
                  <h3 className="text-lg sm:text-xl font-black text-cyan-200">
                    {match.players[match.roundResult.agari.winnerSeat].name} の
                    {match.roundResult.agari.loserSeat === null ? 'ツモ' : 'ロン'}和了！
                    （{match.roundResult.agari.scoreResult.rankName}{' '}
                    {match.roundResult.agari.scoreResult.points.toLocaleString()}点）
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2 bg-black/35 p-3 rounded-xl">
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
                      className="px-2.5 py-1 rounded-lg bg-black/40 border border-cyan-700/50 text-xs font-bold text-cyan-100"
                    >
                      {y.name} ({y.han}翻)
                    </span>
                  ))}
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 text-amber-300 font-black text-lg">
                <Flame className="w-5 h-5" />
                <span>流局（荒牌平局）</span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {match.players.map((p, idx) => {
                const delta = match.roundResult!.pointDeltas[idx];
                return (
                  <div
                    key={p.seat}
                    className="bg-black/40 border border-cyan-800/60 rounded-xl p-2.5 text-xs"
                  >
                    <p className="font-bold text-white">{p.name}</p>
                    <p className="text-amber-300 font-black">
                      {p.score.toLocaleString()}点
                    </p>
                    <p
                      className={`font-bold ${
                        delta > 0
                          ? 'text-emerald-400'
                          : delta < 0
                          ? 'text-rose-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {delta > 0 ? `+${delta.toLocaleString()}` : delta.toLocaleString()}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleNextRound}
                className="px-6 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-sm transition"
              >
                次の局へ進む
              </button>
            </div>
          </div>
        )}

        {/* 終局結果 */}
        {match.phase === 'match_end' && (
          <div className="bg-gradient-to-br from-cyan-950/90 via-slate-900 to-emerald-950/90 border-2 border-cyan-400 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-cyan-200 font-black text-xl">
              <Trophy className="w-6 h-6 text-amber-400" />
              <span>透明牌麻雀 東風戦 終局！ あなたは第{humanRank}位</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              {sortedStandings.map((p, idx) => (
                <div
                  key={p.seat}
                  className={`rounded-xl p-3 border ${
                    p.seat === 0
                      ? 'bg-cyan-500/20 border-cyan-400'
                      : 'bg-black/40 border-cyan-800/50'
                  }`}
                >
                  <p className="text-xs text-cyan-300 font-black">#{idx + 1}</p>
                  <p className="text-sm font-black text-white">{p.name}</p>
                  <p className="text-base font-black text-amber-200">
                    {p.score.toLocaleString()}点
                  </p>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={handleRestartMatch}
              className="px-6 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-sm transition"
            >
              もう一戦打つ
            </button>
          </div>
        )}
      </div>

      {/* Supabase 全国ランキング */}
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
