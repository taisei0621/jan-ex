'use client';

import React from 'react';
import { BarChart3, Trash2 } from 'lucide-react';
import { computeDerivedStats, WashizuPlayerStats } from '@/lib/playerStats';

interface PlayerStatsPanelProps {
  stats: WashizuPlayerStats;
  onReset: () => void;
}

export const PlayerStatsPanel: React.FC<PlayerStatsPanelProps> = ({
  stats,
  onReset,
}) => {
  const d = computeDerivedStats(stats);

  return (
    <section className="bg-white border border-stone-300 rounded-lg p-4 space-y-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-[#146c3f]" />
          <h3 className="text-sm font-bold text-slate-900">
            あなたの対局戦績（自動記録）
          </h3>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="px-2.5 py-1 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-600 text-[11px] font-bold flex items-center gap-1 transition"
        >
          <Trash2 className="w-3 h-3" /> リセット
        </button>
      </div>

      {/* 主要指標グリッド */}
      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2 text-center">
        <div className="bg-stone-50 border border-stone-200 rounded p-2">
          <p className="text-[10px] text-stone-500">平均着順</p>
          <p className="text-sm font-bold text-slate-900">
            {stats.matchesPlayed > 0 ? d.avgPlacement.toFixed(2) : '---'}
          </p>
        </div>
        <div className="bg-stone-50 border border-stone-200 rounded p-2">
          <p className="text-[10px] text-stone-500">対戦数 / 局数</p>
          <p className="text-sm font-bold text-slate-900">
            {stats.matchesPlayed} / {stats.roundsPlayed}
          </p>
        </div>
        <div className="bg-stone-50 border border-stone-200 rounded p-2">
          <p className="text-[10px] text-stone-500">和了率</p>
          <p className="text-sm font-bold text-emerald-700">
            {d.winRate.toFixed(1)}%
          </p>
        </div>
        <div className="bg-stone-50 border border-stone-200 rounded p-2">
          <p className="text-[10px] text-stone-500">放銃率</p>
          <p className="text-sm font-bold text-rose-700">
            {d.dealInRate.toFixed(1)}%
          </p>
        </div>
        <div className="bg-stone-50 border border-stone-200 rounded p-2">
          <p className="text-[10px] text-stone-500">立直率</p>
          <p className="text-sm font-bold text-slate-800">
            {d.riichiRate.toFixed(1)}%
          </p>
        </div>
        <div className="bg-stone-50 border border-stone-200 rounded p-2">
          <p className="text-[10px] text-stone-500">副露率</p>
          <p className="text-sm font-bold text-slate-800">
            {d.meldRate.toFixed(1)}%
          </p>
        </div>
        <div className="bg-stone-50 border border-stone-200 rounded p-2">
          <p className="text-[10px] text-stone-500">平均和了点</p>
          <p className="text-sm font-bold text-amber-700">
            {d.avgWinPoints.toLocaleString()}
          </p>
        </div>
        <div className="bg-stone-50 border border-stone-200 rounded p-2">
          <p className="text-[10px] text-stone-500">最高打点</p>
          <p className="text-sm font-bold text-amber-700">
            {stats.bestRoundPoints.toLocaleString()}
          </p>
        </div>
      </div>

      {/* 着順分布 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-stone-50 border border-stone-200 rounded px-3 py-2">
        <span className="font-bold text-stone-600">着順分布:</span>
        <div className="flex flex-wrap gap-3 font-bold">
          <span className="text-amber-700">1位: {stats.placements[0]}回</span>
          <span className="text-emerald-700">2位: {stats.placements[1]}回</span>
          <span className="text-stone-600">3位: {stats.placements[2]}回</span>
          <span className="text-rose-700">4位: {stats.placements[3]}回</span>
        </div>
        <span className="text-[11px] text-stone-500">
          トップ率 {d.topRate.toFixed(1)}% / 連対率 {d.rentaiRate.toFixed(1)}%
        </span>
      </div>
    </section>
  );
};
