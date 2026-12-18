'use client';

import React, { useEffect, useState } from 'react';
import {
  INITIAL_PLAYER_STATS,
  loadPlayerStats,
  MatchLengthKey,
  resetPlayerStats,
  WashizuPlayerStats,
} from '@/lib/playerStats';
import { PlayerStatsPanel } from './PlayerStatsPanel';
import { LeaderboardPanel } from './LeaderboardPanel';

export const StatsModeView: React.FC = () => {
  const [selectedMode, setSelectedMode] = useState<MatchLengthKey>('tonpuu');
  const [tonpuuStats, setTonpuuStats] = useState<WashizuPlayerStats>(INITIAL_PLAYER_STATS);
  const [hanchanStats, setHanchanStats] = useState<WashizuPlayerStats>(INITIAL_PLAYER_STATS);

  useEffect(() => {
    setTonpuuStats(loadPlayerStats('tonpuu'));
    setHanchanStats(loadPlayerStats('hanchan'));
  }, []);

  const currentStats = selectedMode === 'tonpuu' ? tonpuuStats : hanchanStats;
  const currentTitle =
    selectedMode === 'tonpuu'
      ? '東風戦 戦績（終局時反映）'
      : '東南戦 戦績（終局時反映）';

  return (
    <div className="h-full overflow-y-auto p-3 sm:p-6 bg-[#edf1ee]">
      <div className="max-w-5xl mx-auto space-y-4">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedMode('tonpuu')}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold border transition ${
              selectedMode === 'tonpuu'
                ? 'bg-[#146c3f] text-white border-[#0f5430] shadow-sm'
                : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
            }`}
          >
            東風戦 ({tonpuuStats.matchesPlayed}戦)
          </button>
          <button
            type="button"
            onClick={() => setSelectedMode('hanchan')}
            className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold border transition ${
              selectedMode === 'hanchan'
                ? 'bg-[#146c3f] text-white border-[#0f5430] shadow-sm'
                : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
            }`}
          >
            東南戦 ({hanchanStats.matchesPlayed}戦)
          </button>
        </div>

        <PlayerStatsPanel
          title={currentTitle}
          stats={currentStats}
          onReset={() => {
            const reset = resetPlayerStats(selectedMode);
            if (selectedMode === 'tonpuu') setTonpuuStats(reset);
            else setHanchanStats(reset);
          }}
        />
        <LeaderboardPanel ruleId="washizu" ruleName="透明牌麻雀" scoreUnit="点" />
      </div>
    </div>
  );
};
