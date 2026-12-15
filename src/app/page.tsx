'use client';

import React, { useState } from 'react';
import { WashizuMatchGame } from '@/components/WashizuMatchGame';
import { PaifuModeView } from '@/components/PaifuModeView';
import { StatsModeView } from '@/components/StatsModeView';

type AppMode = 'match' | 'paifu' | 'stats';

export default function Home() {
  const [mode, setMode] = useState<AppMode>('match');
  const [selectedPaifuId, setSelectedPaifuId] = useState<string | null>(null);

  const handleOpenPaifu = (recordId: string) => {
    setSelectedPaifuId(recordId);
    setMode('paifu');
  };

  return (
    <div className="h-[100dvh] overflow-hidden flex flex-col bg-[#1a1c20] text-[#f7f5eb]">
      {/* 薄型ヘッダー（3モード分離） */}
      <header className="h-11 shrink-0 bg-[#141619] border-b border-[#2e323a] px-3 sm:px-5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 bg-[#1e5631] border border-[#e0b868] text-[#e0b868] flex items-center justify-center font-bold text-xs">
            透
          </div>
          <h1 className="text-sm sm:text-base font-bold tracking-tight text-[#f7f5eb]">
            雀EX <span className="text-xs font-normal text-[#9ca3af]">透明牌麻雀</span>
          </h1>
        </div>

        <nav className="flex items-center gap-1">
          {(
            [
              { id: 'match', label: '対局' },
              { id: 'paifu', label: '牌譜再生' },
              { id: 'stats', label: '戦績・データ' },
            ] as { id: AppMode; label: string }[]
          ).map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`px-3 py-1 text-xs font-bold border transition ${
                  active
                    ? 'bg-[#e0b868] text-[#1a1c20] border-[#f5dca0]'
                    : 'bg-[#1a1c20] text-[#9ca3af] border-[#2e323a] hover:text-[#f7f5eb] hover:bg-[#22252b]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* メインエリア（モードごとに完全独立） */}
      <main className="flex-1 min-h-0 overflow-hidden">
        {mode === 'match' && <WashizuMatchGame onOpenPaifu={handleOpenPaifu} />}
        {mode === 'paifu' && <PaifuModeView initialSelectedId={selectedPaifuId} />}
        {mode === 'stats' && <StatsModeView />}
      </main>
    </div>
  );
}
