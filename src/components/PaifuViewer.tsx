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

  return (
    <div
      className={`flex items-center justify-center shrink-0 ${
        isSideways ? 'w-10 h-7' : 'w-7 h-10'
      } ${
        isLatest
          ? 'ring-2 ring-amber-400 rounded-[4px]'
          : highlightBlack
          ? 'ring-2 ring-amber-300 rounded-[4px]'
          : ''
      }`}
    >
      <div className={rotClass}>
        <MahjongTile tile={tile} size="xs" />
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
        className={`bg-black/15 border border-emerald-900/40 rounded p-1.5 min-h-[176px] flex gap-0.5 ${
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
      className={`bg-black/15 border border-emerald-900/40 rounded p-1.5 min-h-[48px] flex gap-0.5 ${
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

const MeldStrip: React.FC<{ melds: Meld[] }> = ({ melds }) => {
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
              size="xs"
              isYoko={t.uid === m.calledTileUid}
            />
          ))}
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
  const doraTileId = getDoraFromIndicator(snap.doraIndicator);
  const lastDiscardUid = snap.lastDiscard?.tile.uid;

  const formatOppTile = (t: WashizuPlayerState['hand'][number]) => {
    if (revealAllHands) return t;
    return t.isGlass ? t : { ...t, isBack: true };
  };

  return (
    <div className="space-y-4">
      {/* 牌譜コントロールバー */}
      <div className="bg-white border border-stone-300 rounded-lg p-3.5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-stone-500">牌譜リプレイ</p>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              {record.title}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRevealAllHands((prev) => !prev)}
              className={`px-3 py-1.5 rounded text-xs font-bold border flex items-center gap-1.5 transition ${
                revealAllHands
                  ? 'bg-amber-400 text-slate-950 border-amber-500'
                  : 'bg-stone-100 text-stone-700 border-stone-300 hover:bg-stone-200'
              }`}
            >
              {revealAllHands ? (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  CPU手牌: 全オープン（黒牌表示）
                </>
              ) : (
                <>
                  <EyeOff className="w-3.5 h-3.5" />
                  CPU手牌: 通常視点（黒牌「？」）
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded bg-stone-800 hover:bg-stone-700 text-white text-xs font-bold flex items-center gap-1 transition"
            >
              <X className="w-3.5 h-3.5" />
              一覧へ戻る
            </button>
          </div>
        </div>

        {/* 再生ステップ操作 */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-stone-50 border border-stone-200 rounded p-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStepIdx(0)}
              disabled={safeIdx === 0}
              className="p-1.5 rounded bg-white border border-stone-300 text-slate-800 disabled:opacity-40 hover:bg-stone-100"
              title="最初へ"
            >
              <ChevronsLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              disabled={safeIdx === 0}
              className="px-2.5 py-1.5 rounded bg-white border border-stone-300 text-slate-800 disabled:opacity-40 hover:bg-stone-100 text-xs font-bold flex items-center gap-0.5"
            >
              <ChevronLeft className="w-4 h-4" /> 1手戻る
            </button>
            <button
              type="button"
              onClick={() => setStepIdx((i) => Math.min(totalSteps - 1, i + 1))}
              disabled={safeIdx >= totalSteps - 1}
              className="px-2.5 py-1.5 rounded bg-[#146c3f] text-white disabled:opacity-40 hover:bg-[#0f5430] text-xs font-bold flex items-center gap-0.5"
            >
              1手進む <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setStepIdx(totalSteps - 1)}
              disabled={safeIdx >= totalSteps - 1}
              className="p-1.5 rounded bg-white border border-stone-300 text-slate-800 disabled:opacity-40 hover:bg-stone-100"
              title="最後へ"
            >
              <ChevronsRight className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={Math.max(0, totalSteps - 1)}
              value={safeIdx}
              onChange={(e) => setStepIdx(Number(e.target.value))}
              className="flex-1 accent-[#146c3f]"
            />
            <span className="text-xs font-bold text-slate-800 shrink-0 tabular-nums">
              {safeIdx + 1} / {totalSteps}手目：{step.label}
            </span>
          </div>
        </div>
      </div>

      {/* 牌譜卓表示 */}
      <div className="mahjong-table-bg border-[6px] border-[#6b4423] rounded-xl p-3 sm:p-4 shadow-lg space-y-3 text-white">
        {/* 対面 */}
        <div className="flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-2 text-xs bg-[#10261b] px-3 py-1 rounded border border-emerald-900">
            <span className="font-bold text-amber-300">
              {getWashizuSeatWindLabel(2, snap.dealerSeat)}
            </span>
            <span className="font-bold text-white">{toimen.name}</span>
            <span className="font-bold text-stone-200">
              {toimen.score.toLocaleString()}
            </span>
            {toimen.isRiichi && (
              <span className="px-1.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                立直
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <div className="flex flex-row-reverse flex-wrap justify-center gap-0.5">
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
            <MeldStrip melds={toimen.melds} />
          </div>
        </div>

        {/* 中央卓 */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
          {/* 上家 */}
          <div className="lg:col-span-2 flex flex-col items-center gap-1.5 bg-black/20 border border-emerald-900/50 rounded-lg p-2">
            <div className="flex flex-wrap items-center justify-center gap-1 text-[11px]">
              <span className="font-bold text-amber-300">
                {getWashizuSeatWindLabel(3, snap.dealerSeat)}
              </span>
              <span className="font-bold text-white">{kami.name}</span>
              <span className="font-bold text-stone-200">
                {kami.score.toLocaleString()}
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-1 gap-0.5 justify-items-center">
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
            <MeldStrip melds={kami.melds} />
          </div>

          {/* 中央十字の河 */}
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
              <div className="sm:col-span-4 bg-[#121e19] border-2 border-[#8c6b3f] rounded-lg p-2.5 text-center space-y-1">
                <p className="text-xs font-bold text-amber-300">
                  東{snap.kyoku}局 {snap.honba}本場
                </p>
                <div className="flex items-center justify-center gap-2">
                  <span className="text-[10px] text-stone-300">
                    ドラ: <strong className="text-white">{TILE_NAMES[doraTileId]}</strong>
                  </span>
                  <MahjongTile tile={{ typeId: snap.doraIndicator }} size="xs" isDora />
                </div>
                <p className="text-[10px] text-stone-300">残 {snap.remainingDraws}枚</p>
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

          {/* 下家 */}
          <div className="lg:col-span-2 flex flex-col items-center gap-1.5 bg-black/20 border border-emerald-900/50 rounded-lg p-2">
            <div className="flex flex-wrap items-center justify-center gap-1 text-[11px]">
              <span className="font-bold text-amber-300">
                {getWashizuSeatWindLabel(1, snap.dealerSeat)}
              </span>
              <span className="font-bold text-white">{shimo.name}</span>
              <span className="font-bold text-stone-200">
                {shimo.score.toLocaleString()}
              </span>
            </div>
            <div className="flex flex-wrap lg:flex-col-reverse gap-0.5 justify-center items-center">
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
            <MeldStrip melds={shimo.melds} />
          </div>
        </div>

        {/* 自分 */}
        <div className="bg-black/25 border border-emerald-900/60 rounded-lg p-3 space-y-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-bold">
              {getWashizuSeatWindLabel(0, snap.dealerSeat)}家
            </span>
            <span className="font-bold text-white">
              {human.name}：{human.score.toLocaleString()}点
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <div className="flex flex-wrap justify-center gap-1">
              {human.hand.map((t) => (
                <MahjongTile key={t.uid} tile={t} size="md" isDora={t.typeId === doraTileId} />
              ))}
              {snap.currentTurnSeat === 0 && snap.currentTsumo && (
                <MahjongTile
                  tile={snap.currentTsumo}
                  size="md"
                  isTsumo
                  isDora={snap.currentTsumo.typeId === doraTileId}
                />
              )}
            </div>
            <MeldStrip melds={human.melds} />
          </div>
        </div>
      </div>
    </div>
  );
};
