'use client';

import React, { useState } from 'react';
import { Layers, Puzzle } from 'lucide-react';
import { RULE_CONFIGS } from '@/engine/rules';
import { WashizuGame } from '@/components/WashizuGame';
import { WashizuMatchGame } from '@/components/WashizuMatchGame';

export default function Home() {
  const [subMode, setSubMode] = useState<'match' | 'puzzle'>('match');
  const activeRule = RULE_CONFIGS.washizu;

  return (
    <div className="min-h-screen flex flex-col">
      {/* ヘッダー */}
      <header className="border-b border-cyan-900/60 bg-black/40 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-400 to-emerald-500 flex items-center justify-center shadow-lg shadow-cyan-500/20 text-slate-950 font-black text-xl">
              透
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-black tracking-tight text-white">
                  雀EX <span className="text-cyan-400 text-sm font-bold">透明牌麻雀</span>
                </h1>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-bold">
                  Glass Mahjong
                </span>
              </div>
              <p className="text-xs text-cyan-200/70">
                4枚中3枚が透明ガラス牌。透けた手牌から黒牌を読む心理戦麻雀
              </p>
            </div>
          </div>

          {/* モード切り替えタブ */}
          <nav className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSubMode('match')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                subMode === 'match'
                  ? 'bg-cyan-400 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'bg-black/40 text-cyan-200/80 hover:bg-cyan-950/60 border border-cyan-800/50'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>4人対局（CPU戦・東風戦）</span>
            </button>
            <button
              type="button"
              onClick={() => setSubMode('puzzle')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                subMode === 'puzzle'
                  ? 'bg-cyan-400 text-slate-950 shadow-md shadow-cyan-500/20'
                  : 'bg-black/40 text-cyan-200/80 hover:bg-cyan-950/60 border border-cyan-800/50'
              }`}
            >
              <Puzzle className="w-4 h-4" />
              <span>当たり牌推理パズル</span>
            </button>
          </nav>
        </div>
      </header>

      {/* メインコンテンツ */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-6 space-y-6">
        {/* ルール説明ヘッダー */}
        <section className="bg-black/30 border border-cyan-800/50 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-white">
                {activeRule.name}
              </h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-cyan-400/15 text-cyan-300 border border-cyan-400/30 font-bold">
                {activeRule.subtitle}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-emerald-200/80 mt-1">
              {activeRule.description}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0 text-[11px] font-semibold text-cyan-200">
            <span className="px-2.5 py-1 rounded-md bg-cyan-950/80 border border-cyan-800/60">
              手牌: {activeRule.normalHandSize}枚
            </span>
            <span className="px-2.5 py-1 rounded-md bg-cyan-950/80 border border-cyan-800/60">
              {activeRule.playerCount}人麻雀
            </span>
            <span className="px-2.5 py-1 rounded-md bg-cyan-950/80 border border-cyan-500/50 text-cyan-300">
              透明ガラス牌 75%（3/4公開）
            </span>
          </div>
        </section>

        {/* ゲームエリア */}
        {subMode === 'match' ? <WashizuMatchGame /> : <WashizuGame />}
      </main>
    </div>
  );
}
