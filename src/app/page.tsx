'use client';

import React, { useState } from 'react';
import { WashizuGame } from '@/components/WashizuGame';
import { WashizuMatchGame } from '@/components/WashizuMatchGame';

export default function Home() {
  const [subMode, setSubMode] = useState<'match' | 'puzzle'>('match');

  return (
    <div className="min-h-screen flex flex-col bg-[#edf1ee] text-slate-800">
      {/* ヘッダー */}
      <header className="bg-white border-b border-stone-300 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-[#146c3f] text-white flex items-center justify-center font-bold text-base">
              透
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 leading-tight">
                雀EX <span className="text-sm font-medium text-stone-500">透明牌麻雀</span>
              </h1>
              <p className="text-[11px] text-stone-500">
                4枚中3枚が透明ガラス牌・1枚が非公開の黒牌で行う4人麻雀
              </p>
            </div>
          </div>

          {/* モード切り替え */}
          <nav className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setSubMode('match')}
              className={`px-3.5 py-1.5 rounded text-xs font-bold border transition ${
                subMode === 'match'
                  ? 'bg-[#146c3f] text-white border-[#0f5430]'
                  : 'bg-stone-100 text-stone-700 border-stone-300 hover:bg-stone-200'
              }`}
            >
              4人対局（CPU戦）
            </button>
            <button
              type="button"
              onClick={() => setSubMode('puzzle')}
              className={`px-3.5 py-1.5 rounded text-xs font-bold border transition ${
                subMode === 'puzzle'
                  ? 'bg-[#146c3f] text-white border-[#0f5430]'
                  : 'bg-stone-100 text-stone-700 border-stone-300 hover:bg-stone-200'
              }`}
            >
              当たり牌推理パズル
            </button>
          </nav>
        </div>
      </header>

      {/* メインコンテンツ */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-4 py-4 space-y-5">
        {subMode === 'match' ? <WashizuMatchGame /> : <WashizuGame />}
      </main>
    </div>
  );
}
