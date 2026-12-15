'use client';

import React, { useEffect, useState } from 'react';
import {
  INITIAL_PLAYER_STATS,
  loadPlayerStats,
  resetPlayerStats,
  WashizuPlayerStats,
} from '@/lib/playerStats';
import { PlayerStatsPanel } from './PlayerStatsPanel';
import { LeaderboardPanel } from './LeaderboardPanel';

export const StatsModeView: React.FC = () => {
  const [stats, setStats] = useState<WashizuPlayerStats>(INITIAL_PLAYER_STATS);

  useEffect(() => {
    setStats(loadPlayerStats());
  }, []);

  return (
    <div className="h-full overflow-y-auto p-3 sm:p-6 bg-[#1a1c20]">
      <div className="max-w-5xl mx-auto space-y-5">
        <PlayerStatsPanel
          stats={stats}
          onReset={() => setStats(resetPlayerStats())}
        />
        <LeaderboardPanel ruleId="washizu" ruleName="透明牌麻雀" scoreUnit="点" />
      </div>
    </div>
  );
};
