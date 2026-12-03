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
  chooseWashizuCpuDiscard,
  evaluateWashizuWin,
  executeWashizuDiscard,
  getWashizuPlayerWaits,
  getWashizuSeatWindLabel,
  initWashizuMatch,
  proceedWashizuNextRound,
  SeatIndex,
  WashizuMatchState,
  WashizuPlayerState,
} from '@/engine/washizuMatchEngine';
import { MahjongTile } from './MahjongTile';
import { LeaderboardPanel } from './LeaderboardPanel';

/**
 * 他家の手牌表示用：ガラス牌は透けて見え、黒牌（!isGlass）は裏向き（isBack）にする
 */
function toVisibleOpponentTile(tile: WashizuPlayerState['hand'][number]) {
  return tile.isGlass ? tile : { ...tile, isBack: true };
}

/**
 * 6枚ごとに折り返す「河（捨て牌）」コンポーネント
 */
const RiverGrid: React.FC<{
  discards: WashizuPlayerState['discards'];
  lastDiscardUid?: string;
  align?: 'left' | 'center' | 'right';
}> = ({ discards, lastDiscardUid, align = 'center' }) => {
  if (discards.length === 0) {
    return (
      <div className="min-h-[46px] flex items-center justify-center text-[10px] text-emerald-200/40 border border-dashed border-emerald-800/40 rounded-xl px-2">
        河なし
      </div>
    );
  }

  return (
    <div
      className={`grid grid-cols-6 gap-1 bg-black/30 border border-emerald-800/40 rounded-xl p-1.5 ${
        align === 'left'
          ? 'justify-items-start'
          : align === 'right'
          ? 'justify-items-end'
          : 'justify-items-center'
      }`}
    >
      {discards.map((d, idx) => {
        const isLatest = lastDiscardUid === d.tile.uid;
        return (
          <div
            key={`${d.tile.uid}-${idx}`}
            className={isLatest ? 'ring-2 ring-amber-400 rounded-[4px]' : ''}
          >
            <MahjongTile
              tile={d.tile}
              size="xs"
              isYoko={Boolean(d.isRiichiDeclare)}
            />
          </div>
        );
      })}
    </div>
  );
};

export const WashizuMatchGame: React.FC = () => {
  const [match, setMatch] = useState<WashizuMatchState | null>(null);
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [riichiArmed, setRiichiArmed] = useState(false);
  const [oneClickDiscard, setOneClickDiscard] = useState(true);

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
        if (!prev || prev.phase !== 'cpu_thinking' || !prev.currentTsumo) return prev;
        const curSeat = prev.currentTurnSeat;

        const tsumoWin = evaluateWashizuWin(
          prev,
          curSeat,
          prev.currentTsumo,
          true
        );
        if (tsumoWin) {
          return applyWashizuAgari(prev, curSeat, null, prev.currentTsumo, tsumoWin);
        }

        const { discardUid, shouldRiichi } = chooseWashizuCpuDiscard(prev, curSeat);
        return executeWashizuDiscard(prev, curSeat, discardUid, shouldRiichi);
      });
    }, 450);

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
      match.currentTsumo &&
      selectedUid
    ) {
      const all14 = [...human.hand, match.currentTsumo];
      const rem13 = all14.filter((t) => t.uid !== selectedUid);
      const picked = all14.find((t) => t.uid === selectedUid);
      if (rem13.length === 13 && picked) {
        return {
          label: `「${TILE_NAMES[picked.typeId]}」を切った場合の待ち`,
          waits: getWashizuPlayerWaits(rem13),
        };
      }
    }

    return {
      label: '現在の待ち',
      waits: getWashizuPlayerWaits(human.hand),
    };
  }, [match, selectedUid]);

  // リーチ可能か判定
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
    if (human.isRiichi || human.score < 1000) return false;
    const all14 = [...human.hand, match.currentTsumo];
    return all14.some((c) => {
      const rem13 = all14.filter((t) => t.uid !== c.uid);
      return getWashizuPlayerWaits(rem13).length > 0;
    });
  }, [match]);

  const handleRestartMatch = useCallback(() => {
    setMatch(initWashizuMatch());
    setSelectedUid(null);
    setRiichiArmed(false);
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
    if (!match || match.phase !== 'ron_prompt' || !match.humanCanRon || !match.lastDiscard) {
      return;
    }
    confetti({ particleCount: 110, spread: 75, origin: { y: 0.6 } });
    setMatch(
      applyWashizuAgari(
        match,
        0,
        match.lastDiscard.seat,
        match.lastDiscard.tile,
        match.humanCanRon
      )
    );
  };

  const handleSkipRon = () => {
    if (!match || match.phase !== 'ron_prompt' || !match.lastDiscard) return;
    const nextSeat = ((match.lastDiscard.seat + 1) % 4) as SeatIndex;
    setMatch(advanceWashizuDraw(match, nextSeat));
  };

  const handleNextRound = () => {
    if (!match) return;
    setSelectedUid(null);
    setRiichiArmed(false);
    setMatch(proceedWashizuNextRound(match));
  };

  if (!match) return null;

  const human = match.players[0];
  const shimo = match.players[1]; // 下家（右）
  const toimen = match.players[2]; // 対面（上）
  const kami = match.players[3]; // 上家（左）
  const remainingDraws = Math.max(0, match.deadWallEndIndex - match.wallIndex);
  const lastDiscardUid = match.lastDiscard?.tile.uid;

  const sortedStandings = [...match.players].sort((a, b) => b.score - a.score);
  const humanRank = sortedStandings.findIndex((p) => p.seat === 0) + 1;

  return (
    <div className="space-y-5">
      {/* 上部バー */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-black/35 border border-cyan-800/50 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-bold">
          <span className="px-3 py-1 rounded-lg bg-cyan-400/20 border border-cyan-400/40 text-cyan-200 font-black">
            透明牌麻雀 東{match.kyoku}局 {match.honba}本場
          </span>
          <span className="text-emerald-200">
            残牌: <strong className="text-white">{remainingDraws}</strong>枚
          </span>
          <span className="text-[11px] text-cyan-300/80 hidden sm:inline">
            ※ガラス牌は全員公開・黒牌（？）のみ非公開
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
            className="px-3.5 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-black flex items-center gap-1.5 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            対局をやり直す
          </button>
        </div>
      </div>

      {/* 上からの視点：4人鷲巣麻雀卓 */}
      <div className="mahjong-table-bg border-2 border-cyan-700/50 rounded-3xl p-3 sm:p-5 shadow-2xl space-y-4">
        {/* === 上側：対面（CPU 2）の手牌（透けて見える） === */}
        <div className="bg-black/35 border border-cyan-800/40 rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded font-black ${
                  match.dealerSeat === 2
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-cyan-200'
                }`}
              >
                {getWashizuSeatWindLabel(2, match.dealerSeat)}家
              </span>
              <span className="font-black text-white">{toimen.name}</span>
              {toimen.isRiichi && (
                <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[10px] font-black">
                  リーチ
                </span>
              )}
              {match.phase === 'cpu_thinking' && match.currentTurnSeat === 2 && (
                <span className="text-[11px] text-amber-300 font-bold animate-pulse">
                  思考中...
                </span>
              )}
            </div>
            <span className="font-black text-amber-300">
              {toimen.score.toLocaleString()}点
            </span>
          </div>

          <div className="flex flex-wrap justify-center gap-1">
            {toimen.hand.map((t) => (
              <MahjongTile
                key={t.uid}
                tile={toVisibleOpponentTile(t)}
                size="xs"
              />
            ))}
          </div>
        </div>

        {/* === 中央エリア（上からの視点の河：上家・中央卓・下家） === */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
          {/* 左：上家（CPU 3）の手牌と河 */}
          <div className="lg:col-span-4 bg-black/30 border border-cyan-800/40 rounded-2xl p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5">
                <span
                  className={`px-2 py-0.5 rounded font-black ${
                    match.dealerSeat === 3
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-cyan-200'
                  }`}
                >
                  {getWashizuSeatWindLabel(3, match.dealerSeat)}家
                </span>
                <span className="font-black text-white">{kami.name}</span>
                {kami.isRiichi && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[10px] font-black">
                    リーチ
                  </span>
                )}
              </div>
              <span className="font-black text-amber-300">
                {kami.score.toLocaleString()}点
              </span>
            </div>

            {/* 上家の透けた手牌 */}
            <div className="flex flex-wrap gap-0.5 justify-center">
              {kami.hand.map((t) => (
                <MahjongTile
                  key={t.uid}
                  tile={toVisibleOpponentTile(t)}
                  size="xs"
                />
              ))}
            </div>

            {/* 上家の河 */}
            <div>
              <p className="text-[10px] text-cyan-300/70 font-bold mb-1">
                上家の河（捨て牌）
              </p>
              <RiverGrid
                discards={kami.discards}
                lastDiscardUid={lastDiscardUid}
                align="left"
              />
            </div>
          </div>

          {/* 中央：卓の全体河（対面の河・中央情報・自分の河） */}
          <div className="lg:col-span-4 space-y-2.5">
            {/* 対面の河 */}
            <div>
              <p className="text-[10px] text-cyan-300/70 font-bold mb-1 text-center">
                対面の河（捨て牌）
              </p>
              <RiverGrid
                discards={toimen.discards}
                lastDiscardUid={lastDiscardUid}
                align="center"
              />
            </div>

            {/* 卓中央の情報ボックス */}
            <div className="bg-slate-950/85 border-2 border-cyan-500/40 rounded-2xl p-3 flex items-center justify-between gap-2">
              <div className="space-y-0.5 text-xs">
                <p className="font-black text-cyan-200">
                  東{match.kyoku}局 {match.honba}本場
                </p>
                <p className="text-[11px] text-emerald-200/80">
                  ドラ: <strong className="text-amber-300">{TILE_NAMES[doraTileId]}</strong>
                </p>
                {match.riichiSticks > 0 && (
                  <p className="text-[11px] text-rose-300 font-bold">
                    供託: {match.riichiSticks}本
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-slate-400">表示牌</span>
                <MahjongTile tile={{ typeId: match.doraIndicator }} size="xs" isDora />
              </div>
            </div>

            {/* 自分の河 */}
            <div>
              <p className="text-[10px] text-emerald-300/80 font-bold mb-1 text-center">
                あなたの河（捨て牌）
              </p>
              <RiverGrid
                discards={human.discards}
                lastDiscardUid={lastDiscardUid}
                align="center"
              />
            </div>
          </div>

          {/* 右：下家（CPU 1）の河と手牌 */}
          <div className="lg:col-span-4 bg-black/30 border border-cyan-800/40 rounded-2xl p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5">
                <span
                  className={`px-2 py-0.5 rounded font-black ${
                    match.dealerSeat === 1
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-800 text-cyan-200'
                  }`}
                >
                  {getWashizuSeatWindLabel(1, match.dealerSeat)}家
                </span>
                <span className="font-black text-white">{shimo.name}</span>
                {shimo.isRiichi && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[10px] font-black">
                    リーチ
                  </span>
                )}
              </div>
              <span className="font-black text-amber-300">
                {shimo.score.toLocaleString()}点
              </span>
            </div>

            {/* 下家の透けた手牌 */}
            <div className="flex flex-wrap gap-0.5 justify-center">
              {shimo.hand.map((t) => (
                <MahjongTile
                  key={t.uid}
                  tile={toVisibleOpponentTile(t)}
                  size="xs"
                />
              ))}
            </div>

            {/* 下家の河 */}
            <div>
              <p className="text-[10px] text-cyan-300/70 font-bold mb-1 text-right">
                下家の河（捨て牌）
              </p>
              <RiverGrid
                discards={shimo.discards}
                lastDiscardUid={lastDiscardUid}
                align="right"
              />
            </div>
          </div>
        </div>

        {/* ロン確認バナー */}
        {match.phase === 'ron_prompt' && match.humanCanRon && match.lastDiscard && (
          <div className="bg-gradient-to-r from-rose-950/95 via-amber-950/90 to-rose-950/95 border-2 border-amber-400 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-pulse">
            <div className="flex items-center gap-3">
              <MahjongTile tile={match.lastDiscard.tile} size="sm" />
              <div>
                <p className="text-sm font-black text-amber-300">
                  {match.players[match.lastDiscard.seat].name} の「
                  {TILE_NAMES[match.lastDiscard.tile.typeId]}」でロンできます！
                </p>
                <p className="text-xs text-white">
                  {match.humanCanRon.rankName} {match.humanCanRon.points.toLocaleString()}点
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleHumanRon}
                className="px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-sm shadow-lg"
              >
                ロン！
              </button>
              <button
                type="button"
                onClick={handleSkipRon}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-1"
              >
                <SkipForward className="w-3.5 h-3.5" /> スルー
              </button>
            </div>
          </div>
        )}

        {/* リアルタイム待ち牌 & リーチ宣言 */}
        {(match.phase === 'player_action' || match.phase === 'cpu_thinking') && (
          <div className="bg-black/35 border border-cyan-800/40 rounded-2xl p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black text-cyan-300 flex items-center gap-1.5">
                <Eye className="w-4 h-4" />
                {waitPreview.label}（{waitPreview.waits.length}種）
              </span>
              <div className="flex items-center gap-2">
                {canDeclareRiichiNow && (
                  <button
                    type="button"
                    onClick={() => setRiichiArmed((prev) => !prev)}
                    className={`px-3.5 py-1 rounded-lg text-xs font-black transition ${
                      riichiArmed
                        ? 'bg-rose-500 text-white ring-2 ring-amber-300'
                        : 'bg-rose-500/20 hover:bg-rose-500/40 border border-rose-400 text-rose-200'
                    }`}
                  >
                    {riichiArmed ? 'リーチ宣言中（切る牌を選択）' : 'リーチ (-1,000点)'}
                  </button>
                )}
                {human.isRiichi && (
                  <span className="px-2.5 py-0.5 rounded-full bg-rose-500/25 border border-rose-400 text-rose-200 text-xs font-black">
                    リーチ中（ツモ切り）
                  </span>
                )}
              </div>
            </div>

            {waitPreview.waits.length === 0 ? (
              <p className="text-xs text-slate-400">ノーテン</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {waitPreview.waits.map((tid) => (
                  <div
                    key={tid}
                    className="flex items-center gap-1 bg-cyan-950/60 border border-cyan-700/50 px-2 py-1 rounded-lg"
                  >
                    <MahjongTile tile={{ typeId: tid }} size="xs" />
                    <span className="text-[11px] font-bold text-cyan-100">
                      {TILE_NAMES[tid]}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* === 下側：自分の手牌（13枚＋ツモ牌） === */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span
                className={`px-2 py-0.5 rounded text-xs font-black ${
                  match.dealerSeat === 0
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-slate-800 text-cyan-200'
                }`}
              >
                {getWashizuSeatWindLabel(0, match.dealerSeat)}家
              </span>
              <span className="text-xs sm:text-sm font-black text-white">
                {human.name}：{human.score.toLocaleString()}点
              </span>
              {match.phase === 'player_action' && (
                <span className="text-xs text-amber-300 font-bold animate-pulse">
                  あなたのツモ番です
                </span>
              )}
            </div>

            {humanTsumoWin && match.phase === 'player_action' && (
              <button
                type="button"
                onClick={handleHumanTsumo}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 text-slate-950 font-black text-sm shadow-lg animate-bounce flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                ツモ！（{humanTsumoWin.rankName} {humanTsumoWin.points.toLocaleString()}点）
              </button>
            )}
          </div>

          <div className="bg-black/45 border border-cyan-700/50 rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-center gap-1 sm:gap-1.5">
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

                {/* 和了者の手牌をすべて公開（黒牌も含む） */}
                <div className="flex flex-wrap items-center gap-1 bg-black/35 p-3 rounded-xl">
                  {match.players[match.roundResult.agari.winnerSeat].hand.map((t) => (
                    <MahjongTile key={t.uid} tile={t} size="sm" />
                  ))}
                  <MahjongTile
                    tile={match.roundResult.agari.winningTile}
                    size="sm"
                    isTsumo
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
