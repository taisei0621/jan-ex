'use client';

import React, { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  EyeOff,
  X,
} from 'lucide-react';
import { TILE_NAMES } from '@/engine/tiles';
import { getDoraFromIndicator } from '@/engine/mightyEngine';
import {
  getWashizuSeatWindLabel,
  Meld,
  SeatIndex,
  WashizuPlayerState,
} from '@/engine/washizuMatchEngine';
import { PaifuRoundRecord } from '@/lib/paifu';
import { MahjongTile } from './MahjongTile';

interface PaifuViewerProps {
  record: PaifuRoundRecord;
  onClose: () => void;
}

const RotatedTile: React.FC<{
  tile: Parameters<typeof MahjongTile>[0]['tile'];
  angle: 0 | 90 | 180 | -90;
  isRiichiDeclare?: boolean;
  isLatest?: boolean;
  highlightBlack?: boolean;
}> = ({
  tile,
  angle,
  isRiichiDeclare = false,
  isLatest = false,
  highlightBlack = false,
}) => {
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

  const boxClass = isSideways
    ? 'w-[25px] h-[18px] sm:w-[34px] sm:h-[24px] md:w-[38px] md:h-[28px] lg:w-[44px] lg:h-[32px]'
    : 'w-[18px] h-[25px] sm:w-[24px] sm:h-[34px] md:w-[28px] md:h-[38px] lg:w-[32px] lg:h-[44px]';

  return (
    <div
      className={`flex items-center justify-center shrink-0 ${boxClass} ${
        isLatest
          ? 'ring-2 ring-amber-400 rounded-[3px]'
          : highlightBlack
          ? 'ring-2 ring-amber-300 rounded-[3px]'
          : ''
      }`}
    >
      <div className={rotClass}>
        <MahjongTile tile={tile} size="xxs" />
      </div>
    </div>
  );
};

const RiverGrid: React.FC<{
  discards: WashizuPlayerState['discards'];
  lastDiscardUid?: string;
  label: string;
  seatPosition: 'bottom' | 'top' | 'left' | 'right';
}> = ({ discards, lastDiscardUid, label, seatPosition }) => {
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
              isRiichiDeclare={Boolean(d.isRiichiDeclare)}
              isLatest={lastDiscardUid === d.tile.uid}
            />
          ))}
        </div>
      ))}
    </div>
  );
};

const MeldStrip: React.FC<{
  melds: Meld[];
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
                isRiichiDeclare={m.type !== 'ankan' && t.uid === m.calledTileUid}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
};

export const PaifuViewer: React.FC<PaifuViewerProps> = ({ record, onClose }) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [revealAllHands, setRevealAllHands] = useState(true);

  const totalSteps = record.steps.length;
  const safeIdx = Math.min(Math.max(0, stepIdx), Math.max(0, totalSteps - 1));
  const step = record.steps[safeIdx];
  if (!step) return null;

  const snap = step.snapshot;
  const human = snap.players[0];
  const shimo = snap.players[1];
  const toimen = snap.players[2];
  const kami = snap.players[3];
  const activeDoraIndicators = snap.doraIndicators?.length
    ? snap.doraIndicators
    : [{ uid: 'd0', typeId: snap.doraIndicator }];
  const doraTileIds = new Set(
    activeDoraIndicators.map((ind) => getDoraFromIndicator(ind.typeId))
  );
  const doraTileId = getDoraFromIndicator(snap.doraIndicator);
  const lastDiscardUid = snap.lastDiscard?.tile.uid;
  const roundWindLabel = snap.roundWind === 28 ? '南' : '東';

  const formatOppTile = (t: WashizuPlayerState['hand'][number]) => {
    if (revealAllHands) return t;
    return t.isGlass ? t : { ...t, isBack: true };
  };

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden">
      {/* 牌譜コントロールバー（対局画面と同じ白バー） */}
      <div className="shrink-0 bg-white border border-stone-300 rounded-lg px-2 sm:px-3 py-1.5 shadow-sm space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded bg-[#146c3f] text-white font-bold shrink-0">
              牌譜再生
            </span>
            <h3 className="font-bold text-slate-900 truncate">{record.title}</h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRevealAllHands((prev) => !prev)}
              className={`px-2.5 py-1 rounded text-[11px] font-bold border flex items-center gap-1 transition ${
                revealAllHands
                  ? 'bg-amber-400 text-slate-950 border-amber-500'
                  : 'bg-stone-100 text-stone-700 border-stone-300 hover:bg-stone-200'
              }`}
            >
              {revealAllHands ? (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  手牌全オープン
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  通常視点
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-white text-[11px] font-bold flex items-center gap-1 transition"
            >
              <X className="w-3.5 h-3.5" />
              一覧へ戻る
            </button>
          </div>
        </div>

        {/* 再生ステップ操作 */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-stone-50 border border-stone-200 rounded px-2 py-1">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setStepIdx(0)}
              disabled={safeIdx === 0}
              className="p-1 rounded bg-white border border-stone-300 text-slate-800 disabled:opacity-40 hover:bg-stone-100"
              title="最初へ"
            >
              <ChevronsLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              disabled={safeIdx === 0}
              className="px-2 py-1 rounded bg-white border border-stone-300 text-slate-800 disabled:opacity-40 hover:bg-stone-100 text-[11px] font-bold flex items-center gap-0.5"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> 戻る
            </button>
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(totalSteps - 1, i + 1))}
              disabled={safeIdx >= totalSteps - 1}
              className="px-2 py-1 rounded bg-[#146c3f] text-white disabled:opacity-40 hover:bg-[#0f5430] text-[11px] font-bold flex items-center gap-0.5"
            >
              進む <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setStepIdx(totalSteps - 1)}
              disabled={safeIdx >= totalSteps - 1}
              className="p-1 rounded bg-white border border-stone-300 text-slate-800 disabled:opacity-40 hover:bg-stone-100"
              title="最後へ"
            >
              <ChevronsRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={Math.max(0, totalSteps - 1)}
              value={safeIdx}
              onChange={(e) => setStepIdx(Number(e.target.value))}
              className="flex-1 accent-[#146c3f]"
            />
            <span className="text-[11px] font-bold text-slate-800 shrink-0 tabular-nums">
              {safeIdx + 1}/{totalSteps}手目：{step.label}
            </span>
          </div>
        </div>
      </div>

      {/* === 対局画面と完全同一デザインの牌譜卓 === */}
      <div className="flex-1 min-h-0 mahjong-table-bg border-[6px] border-[#6b4423] rounded-xl p-2 sm:p-3 shadow-lg flex flex-col justify-between relative overflow-hidden text-white">
        {/* 左上：ドラ表示牌パネル */}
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
                {ind.isGlass !== undefined && (
                  <span
                    className={`px-1 rounded text-[8px] sm:text-[9px] font-black leading-tight ${
                      ind.isGlass
                        ? 'bg-cyan-500/30 text-cyan-200 border border-cyan-300/50'
                        : 'bg-stone-900 text-amber-300 border border-amber-400/70'
                    }`}
                  >
                    {ind.isGlass ? '透' : '黒'}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 1. 対面（上辺） */}
        <div className="shrink-0 flex flex-col items-center gap-1">
          <div
            className={`flex items-center gap-2 text-[11px] bg-[#14171a] px-2.5 py-0.5 border tabular-nums ${
              toimen.isRiichi ? 'border-[#b32424]' : 'border-[#363a44]'
            }`}
          >
            <span className="font-bold text-[#e0b868]">
              {getWashizuSeatWindLabel(2, snap.dealerSeat)}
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
                  tile={formatOppTile(t)}
                  angle={180}
                  highlightBlack={revealAllHands && !t.isGlass}
                />
              ))}
              {snap.currentTurnSeat === 2 && snap.currentTsumo && (
                <RotatedTile
                  tile={formatOppTile(snap.currentTsumo)}
                  angle={180}
                  highlightBlack={revealAllHands && !snap.currentTsumo.isGlass}
                />
              )}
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
                {getWashizuSeatWindLabel(3 as SeatIndex, snap.dealerSeat)}
              </span>
              <span className="font-bold text-[#f7f5eb] max-w-[44px] sm:max-w-none truncate">
                {kami.name}
              </span>
              <span className="font-bold text-[#e0b868]">
                {kami.score.toLocaleString()}
              </span>
            </div>
            <div className="flex flex-col gap-px sm:gap-0.5 items-center">
              {kami.hand.map((t) => (
                <RotatedTile
                  key={t.uid}
                  tile={formatOppTile(t)}
                  angle={90}
                  highlightBlack={revealAllHands && !t.isGlass}
                />
              ))}
              {snap.currentTurnSeat === 3 && snap.currentTsumo && (
                <RotatedTile
                  tile={formatOppTile(snap.currentTsumo)}
                  angle={90}
                  highlightBlack={revealAllHands && !snap.currentTsumo.isGlass}
                />
              )}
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

              <div className="w-[96px] sm:w-[158px] md:w-[172px] lg:w-[190px] h-[124px] sm:h-[174px] md:h-[196px] lg:h-[224px] bg-[#14171a] border-2 border-[#e0b868]/60 p-1 sm:p-2 flex flex-col justify-between text-center tabular-nums">
                <div className="text-[8px] sm:text-[10px] flex items-center justify-between text-[#9ca3af]">
                  <span className={snap.currentTurnSeat === 2 ? 'text-[#e0b868] font-bold' : ''}>
                    対:{getWashizuSeatWindLabel(2, snap.dealerSeat)}
                  </span>
                  <span className="text-[#f7f5eb] font-bold">残 {snap.remainingDraws}</span>
                </div>

                <div className="border-y border-[#2c3038] py-0.5 sm:py-1.5 space-y-0.5 sm:space-y-1">
                  <p className="text-[10px] sm:text-xs font-bold text-[#e0b868]">
                    {roundWindLabel}{snap.kyoku}局 {snap.honba}本場
                  </p>
                  <p className="text-[9px] sm:text-[10px] text-[#d1d5db]">
                    ドラ {activeDoraIndicators.length}枚 ({TILE_NAMES[doraTileId]}等)
                  </p>
                  <p className="text-[9px] sm:text-[10px] text-[#b32424] font-bold h-3 sm:h-3.5">
                    {snap.riichiSticks > 0 ? `供託 ${snap.riichiSticks}本` : ''}
                  </p>
                </div>

                <div className="text-[8px] sm:text-[10px] flex items-center justify-between text-[#9ca3af]">
                  <span className={snap.currentTurnSeat === 3 ? 'text-[#e0b868] font-bold' : ''}>
                    上:{getWashizuSeatWindLabel(3, snap.dealerSeat)}
                  </span>
                  <span className={snap.currentTurnSeat === 0 ? 'text-[#e0b868] font-bold' : ''}>
                    自:{getWashizuSeatWindLabel(0, snap.dealerSeat)}
                  </span>
                  <span className={snap.currentTurnSeat === 1 ? 'text-[#e0b868] font-bold' : ''}>
                    下:{getWashizuSeatWindLabel(1, snap.dealerSeat)}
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
                {getWashizuSeatWindLabel(1, snap.dealerSeat)}
              </span>
              <span className="font-bold text-[#f7f5eb] max-w-[44px] sm:max-w-none truncate">
                {shimo.name}
              </span>
              <span className="font-bold text-[#e0b868]">
                {shimo.score.toLocaleString()}
              </span>
            </div>
            <MeldStrip melds={shimo.melds} seatPosition="right" />
            <div className="flex flex-col-reverse gap-px sm:gap-0.5 items-center">
              {shimo.hand.map((t) => (
                <RotatedTile
                  key={t.uid}
                  tile={formatOppTile(t)}
                  angle={-90}
                  highlightBlack={revealAllHands && !t.isGlass}
                />
              ))}
              {snap.currentTurnSeat === 1 && snap.currentTsumo && (
                <RotatedTile
                  tile={formatOppTile(snap.currentTsumo)}
                  angle={-90}
                  highlightBlack={revealAllHands && !snap.currentTsumo.isGlass}
                />
              )}
            </div>
          </div>
        </div>

        {/* 3. 自分の下部エリア */}
        <div className="shrink-0 space-y-0.5 sm:space-y-1">
          <div className="h-8 sm:h-10 flex items-center justify-between px-1.5 sm:px-2 bg-[#14171a]/85 border border-white/10">
            <div className="flex items-center gap-1.5 sm:gap-2 text-[10px] sm:text-xs tabular-nums">
              <span className="px-1 sm:px-1.5 py-0.5 bg-[#e0b868] text-[#1a1c20] font-bold">
                {getWashizuSeatWindLabel(0, snap.dealerSeat)}家
              </span>
              <span className="font-bold text-[#f7f5eb]">
                {human.name}：{human.score.toLocaleString()}点
              </span>
            </div>
          </div>

          <div className="min-h-[126px] sm:min-h-0 sm:h-[68px] flex flex-wrap items-center justify-center gap-1.5 sm:gap-3 bg-black/25 border border-white/10 px-1 sm:px-2 py-1 sm:py-0">
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-1 max-w-[332px] sm:max-w-none">
              {human.hand.map((t) => (
                <MahjongTile
                  key={t.uid}
                  tile={t}
                  size="md"
                  isDora={doraTileIds.has(t.typeId)}
                />
              ))}
              {snap.currentTurnSeat === 0 && snap.currentTsumo && (
                <MahjongTile
                  tile={snap.currentTsumo}
                  size="md"
                  isTsumo
                  isDora={doraTileIds.has(snap.currentTsumo.typeId)}
                />
              )}
            </div>
            <MeldStrip melds={human.melds} seatPosition="bottom" />
          </div>
        </div>
      </div>
    </div>
  );
};
