'use client';

import React, { useState } from 'react';
import { Play, History, BarChart3 } from 'lucide-react';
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
      {/* ヘッダー（大きくて押しやすい3モードタブ） */}
      <header className="h-12 sm:h-16 shrink-0 bg-white border-b border-stone-300 px-2 sm:px-6 flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#146c3f] text-white flex items-center justify-center font-bold text-sm sm:text-base shadow-sm shrink-0">
            透
          </div>
          <div>
            <h1 className="text-sm sm:text-lg font-bold tracking-tight text-slate-900 leading-tight whitespace-nowrap">
              雀EX <span className="text-[11px] sm:text-sm font-medium text-stone-500">透明牌麻雀</span>
            </h1>
            <p className="text-[11px] text-stone-500 hidden sm:block">
              4枚中3枚が透明ガラス牌・1枚が非公開の黒牌
            </p>
          </div>
        </div>

        <nav className="flex items-center gap-1 sm:gap-2">
          {(
            [
              { id: 'match', label: '対局', icon: <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> },
              { id: 'paifu', label: '牌譜', icon: <History className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> },
              { id: 'stats', label: '戦績', icon: <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> },
            ] as { id: AppMode; label: string; icon: React.ReactNode }[]
          ).map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === 'paifu') setSelectedPaifuId(null);
                  setMode(tab.id);
                }}
                className={`px-2.5 sm:px-5 py-1.5 sm:py-2.5 rounded-lg text-[11px] sm:text-sm font-bold border flex items-center gap-1 sm:gap-1.5 transition shadow-sm whitespace-nowrap ${
                  active
                    ? 'bg-[#146c3f] text-white border-[#0f5430]'
                    : 'bg-stone-100 text-stone-700 border-stone-300 hover:bg-stone-200'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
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
