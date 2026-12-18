'use client';

import React, { useState } from 'react';
import { History, BarChart3, ArrowLeft } from 'lucide-react';
import { WashizuMatchGame } from '@/components/WashizuMatchGame';
import { PaifuModeView } from '@/components/PaifuModeView';
import { StatsModeView } from '@/components/StatsModeView';
import { MahjongTile } from '@/components/MahjongTile';

type AppMode = 'match' | 'paifu' | 'stats';

export default function Home() {
  const [showTitle, setShowTitle] = useState(true);
  const [mode, setMode] = useState<AppMode>('match');
  const [selectedPaifuId, setSelectedPaifuId] = useState<string | null>(null);

  const handleOpenPaifu = (recordId?: string) => {
    setSelectedPaifuId(recordId ?? null);
    setMode('paifu');
  };

  if (showTitle) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => setShowTitle(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') setShowTitle(false);
        }}
        className="h-[100dvh] w-full mahjong-table-bg flex flex-col items-center justify-center p-6 cursor-pointer select-none relative overflow-hidden"
      >
        <div className="absolute inset-3 sm:inset-6 border-2 border-[#e0b868]/40 rounded-2xl pointer-events-none" />

        <div className="relative z-10 text-center space-y-6 max-w-2xl">
          <div className="flex items-center justify-center gap-2 sm:gap-3 opacity-90">
            <MahjongTile tile={{ typeId: 31, isGlass: true }} size="sm" />
            <MahjongTile tile={{ typeId: 32, isGlass: true }} size="sm" />
            <MahjongTile tile={{ typeId: 33, isGlass: false }} size="sm" />
            <MahjongTile tile={{ typeId: 31, isGlass: true }} size="sm" />
          </div>

          <div className="space-y-2">
            <p className="text-xs sm:text-sm tracking-[0.45em] text-[#e0b868] font-bold">
              すけじゃん
            </p>
            <h1 className="text-6xl sm:text-8xl font-black tracking-[0.18em] text-[#f7f5eb] drop-shadow-[0_6px_20px_rgba(0,0,0,0.65)]">
              透雀
            </h1>
            <p className="text-xs sm:text-sm text-emerald-100/85 pt-2 leading-relaxed">
              4枚中3枚が透明ガラス牌、1枚だけが非公開の黒牌。
              <br className="hidden sm:inline" />
              透ける手牌と河から黒牌を読み切る心理戦麻雀
            </p>
          </div>

          <div className="pt-4">
            <span className="inline-block px-7 py-3 rounded-full bg-black/35 border border-[#e0b868]/70 text-[#e0b868] font-bold text-xs sm:text-sm tracking-widest animate-pulse">
              CLICK / TAP TO START
            </span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] overflow-hidden flex flex-col bg-[#edf1ee] text-slate-800">
      {mode !== 'match' && (
        <div className="h-12 shrink-0 bg-white border-b border-stone-300 px-3 sm:px-6 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMode('match')}
            className="px-3 py-1.5 rounded-lg bg-[#146c3f] hover:bg-[#0f5430] text-white font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-sm"
          >
            <ArrowLeft className="w-4 h-4" /> ロビーへ戻る
          </button>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleOpenPaifu()}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 ${
                mode === 'paifu'
                  ? 'bg-[#146c3f] text-white border-[#0f5430]'
                  : 'bg-stone-100 text-stone-700 border-stone-300 hover:bg-stone-200'
              }`}
            >
              <History className="w-3.5 h-3.5" /> 牌譜
            </button>
            <button
              type="button"
              onClick={() => setMode('stats')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 ${
                mode === 'stats'
                  ? 'bg-[#146c3f] text-white border-[#0f5430]'
                  : 'bg-stone-100 text-stone-700 border-stone-300 hover:bg-stone-200'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" /> 戦績
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 min-h-0 overflow-hidden">
        {mode === 'match' && (
          <WashizuMatchGame
            onOpenPaifu={handleOpenPaifu}
            onOpenStats={() => setMode('stats')}
            onBackToTitle={() => setShowTitle(true)}
          />
        )}
        {mode === 'paifu' && <PaifuModeView initialSelectedId={selectedPaifuId} />}
        {mode === 'stats' && <StatsModeView />}
      </main>
    </div>
  );
}
