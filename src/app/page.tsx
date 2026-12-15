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
    <div className="h-[100dvh] overflow-hidden flex flex-col bg-[#edf1ee] text-slate-800">
      {/* ヘッダー（3モード分離） */}
      <header className="h-12 shrink-0 bg-white border-b border-stone-300 px-3 sm:px-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded bg-[#146c3f] text-white flex items-center justify-center font-bold text-sm">
            透
          </div>
          <h1 className="text-sm sm:text-base font-bold tracking-tight text-slate-900">
            雀EX <span className="text-xs font-medium text-stone-500">透明牌麻雀</span>
          </h1>
        </div>

        <nav className="flex items-center gap-1.5">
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
                className={`px-3.5 py-1.5 rounded text-xs font-bold border transition ${
                  active
                    ? 'bg-[#146c3f] text-white border-[#0f5430]'
                    : 'bg-stone-100 text-stone-700 border-stone-300 hover:bg-stone-200'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* メインエリア（モードごとに完全分離） */}
      <main className="flex-1 min-h-0 overflow-hidden">
        {mode === 'match' && <WashizuMatchGame onOpenPaifu={handleOpenPaifu} />}
        {mode === 'paifu' && <PaifuModeView initialSelectedId={selectedPaifuId} />}
        {mode === 'stats' && <StatsModeView />}
      </main>
    </div>
  );
}
