'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Trophy, RefreshCw } from 'lucide-react';
import {
  fetchLeaderboard,
  LeaderboardEntry,
  LeaderboardRuleId,
  submitLeaderboardScore,
} from '@/lib/scoreRepository';

interface LeaderboardPanelProps {
  ruleId: LeaderboardRuleId;
  ruleName: string;
  scoreUnit?: string;
  latestScore?: {
    score: number;
    rankName: string;
    detailSummary: string;
    turnsUsed: number;
  } | null;
}

export const LeaderboardPanel: React.FC<LeaderboardPanelProps> = ({
  ruleId,
  ruleName,
  scoreUnit = '点',
  latestScore = null,
}) => {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [source, setSource] = useState<'supabase' | 'local'>('local');
  const [loading, setLoading] = useState(false);
  const [playerName, setPlayerName] = useState('名無しの雀士');
  const [submittedKey, setSubmittedKey] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetchLeaderboard(ruleId);
    setEntries(res.entries);
    setSource(res.source);
    setLoading(false);
  }, [ruleId]);

  useEffect(() => {
    load();
    try {
      const savedName = localStorage.getItem('jan_ex_player_name');
      if (savedName) setPlayerName(savedName);
    } catch {
      // ignore
    }
  }, [load]);

  const currentScoreKey = latestScore
    ? `${ruleId}-${latestScore.score}-${latestScore.rankName}-${latestScore.turnsUsed}`
    : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!latestScore || submitting || currentScoreKey === submittedKey) return;
    setSubmitting(true);
    try {
      localStorage.setItem('jan_ex_player_name', playerName.trim() || '名無しの雀士');
    } catch {
      // ignore
    }
    await submitLeaderboardScore({
      ruleId,
      playerName,
      score: latestScore.score,
      rankName: latestScore.rankName,
      detailSummary: latestScore.detailSummary,
      turnsUsed: latestScore.turnsUsed,
    });
    setSubmittedKey(currentScoreKey);
    setSubmitting(false);
    await load();
  };

  return (
    <section className="bg-white border border-stone-300 rounded-lg p-4 space-y-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-amber-600" />
          <h3 className="text-sm font-bold text-slate-900">
            {ruleName} ランキング TOP 10
          </h3>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] px-2 py-0.5 rounded bg-stone-100 text-stone-600 border border-stone-300">
            {source === 'supabase' ? 'Supabase 同期' : 'ローカル保存'}
          </span>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="p-1.5 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-700 transition"
            title="ランキングを再読み込み"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {latestScore && (
        <form
          onSubmit={handleSubmit}
          className="bg-amber-50 border border-amber-300 rounded p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="text-xs tabular-nums">
            <span className="text-amber-900 font-bold">
              今回の記録: {latestScore.score.toLocaleString()}
              {scoreUnit}（{latestScore.rankName}）
            </span>
            <p className="text-stone-600 mt-0.5 truncate max-w-md">
              {latestScore.detailSummary}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              maxLength={20}
              placeholder="雀士名"
              className="px-2.5 py-1.5 rounded bg-white border border-stone-300 text-xs text-slate-900 focus:outline-none focus:border-[#146c3f] w-32"
            />
            <button
              type="submit"
              disabled={submitting || currentScoreKey === submittedKey}
              className="px-3.5 py-1.5 rounded bg-[#146c3f] hover:bg-[#0f5430] disabled:bg-stone-300 disabled:text-stone-500 text-white text-xs font-bold transition"
            >
              {currentScoreKey === submittedKey ? '登録済み' : '登録する'}
            </button>
          </div>
        </form>
      )}

      {entries.length === 0 ? (
        <p className="text-xs text-stone-500 py-1">
          まだランキング記録がありません。終局すると記録を登録できます。
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500">
                <th className="py-1.5 pr-3">順位</th>
                <th className="py-1.5 pr-3">雀士名</th>
                <th className="py-1.5 pr-3">スコア</th>
                <th className="py-1.5 pr-3">詳細</th>
                <th className="py-1.5">日付</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {entries.map((entry, idx) => (
                <tr key={entry.id} className="hover:bg-stone-50">
                  <td className="py-1.5 pr-3 font-bold text-amber-700">#{idx + 1}</td>
                  <td className="py-1.5 pr-3 font-bold text-slate-900">
                    {entry.player_name}
                  </td>
                  <td className="py-1.5 pr-3 font-bold text-slate-800">
                    {entry.score.toLocaleString()}
                    {scoreUnit}{' '}
                    <span className="text-[10px] font-normal text-stone-500">
                      ({entry.rank_name})
                    </span>
                  </td>
                  <td className="py-1.5 pr-3 text-stone-600 max-w-xs truncate">
                    {entry.detail_summary}
                  </td>
                  <td className="py-1.5 text-stone-400">
                    {new Date(entry.created_at).toLocaleDateString('ja-JP')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
