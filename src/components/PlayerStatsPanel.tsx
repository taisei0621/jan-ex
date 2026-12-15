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
    <section className="bg-[#22252b] border border-[#363a44] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-[#e0b868]" />
          <h3 className="text-sm font-bold text-[#f7f5eb]">
            対局戦績データ
          </h3>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="px-2.5 py-1 bg-[#1a1c20] hover:bg-[#2c3038] border border-[#3e434e] text-[#a8adb8] text-[11px] font-bold flex items-center gap-1 transition"
        >
          <Trash2 className="w-3 h-3" /> リセット
        </button>
      </div>

      {/* 主要指標グリッド */}
      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2 text-center tabular-nums">
        <div className="bg-[#1a1c20] border border-[#323640] p-2.5">
          <p className="text-[10px] text-[#9ca3af]">平均着順</p>
          <p className="text-sm font-bold text-[#e0b868] mt-0.5">
            {stats.matchesPlayed > 0 ? d.avgPlacement.toFixed(2) : '---'}
          </p>
        </div>
        <div className="bg-[#1a1c20] border border-[#323640] p-2.5">
          <p className="text-[10px] text-[#9ca3af]">対戦数 / 局数</p>
          <p className="text-sm font-bold text-[#f7f5eb] mt-0.5">
            {stats.matchesPlayed} / {stats.roundsPlayed}
          </p>
        </div>
        <div className="bg-[#1a1c20] border border-[#323640] p-2.5">
          <p className="text-[10px] text-[#9ca3af]">和了率</p>
          <p className="text-sm font-bold text-[#6ee7b7] mt-0.5">
            {d.winRate.toFixed(1)}%
          </p>
        </div>
        <div className="bg-[#1a1c20] border border-[#323640] p-2.5">
          <p className="text-[10px] text-[#9ca3af]">放銃率</p>
          <p className="text-sm font-bold text-[#e06c6c] mt-0.5">
            {d.dealInRate.toFixed(1)}%
          </p>
        </div>
        <div className="bg-[#1a1c20] border border-[#323640] p-2.5">
          <p className="text-[10px] text-[#9ca3af]">立直率</p>
          <p className="text-sm font-bold text-[#f7f5eb] mt-0.5">
            {d.riichiRate.toFixed(1)}%
          </p>
        </div>
        <div className="bg-[#1a1c20] border border-[#323640] p-2.5">
          <p className="text-[10px] text-[#9ca3af]">副露率</p>
          <p className="text-sm font-bold text-[#f7f5eb] mt-0.5">
            {d.meldRate.toFixed(1)}%
          </p>
        </div>
        <div className="bg-[#1a1c20] border border-[#323640] p-2.5">
          <p className="text-[10px] text-[#9ca3af]">平均和了点</p>
          <p className="text-sm font-bold text-[#e0b868] mt-0.5">
            {d.avgWinPoints.toLocaleString()}
          </p>
        </div>
        <div className="bg-[#1a1c20] border border-[#323640] p-2.5">
          <p className="text-[10px] text-[#9ca3af]">最高打点</p>
          <p className="text-sm font-bold text-[#e0b868] mt-0.5">
            {stats.bestRoundPoints.toLocaleString()}
          </p>
        </div>
      </div>

      {/* 着順分布 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#1a1c20] border border-[#323640] px-3 py-2 tabular-nums">
        <span className="font-bold text-[#9ca3af]">着順分布:</span>
        <div className="flex flex-wrap gap-4 font-bold">
          <span className="text-[#e0b868]">1位: {stats.placements[0]}回</span>
          <span className="text-[#6ee7b7]">2位: {stats.placements[1]}回</span>
          <span className="text-[#d1d5db]">3位: {stats.placements[2]}回</span>
          <span className="text-[#e06c6c]">4位: {stats.placements[3]}回</span>
        </div>
        <span className="text-[11px] text-[#9ca3af]">
          トップ率 {d.topRate.toFixed(1)}% / 連対率 {d.rentaiRate.toFixed(1)}%
        </span>
      </div>
    </section>
  );
};
