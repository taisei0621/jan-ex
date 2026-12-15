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
    <section className="bg-[#22252b] border border-[#363a44] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Trophy className="w-4 h-4 text-[#e0b868]" />
          <h3 className="text-sm font-bold text-[#f7f5eb]">
            {ruleName} ランキング TOP 10
          </h3>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[11px] px-2 py-0.5 bg-[#1a1c20] text-[#9ca3af] border border-[#323640]">
            {source === 'supabase' ? 'Supabase 同期' : 'ローカル保存'}
          </span>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="p-1.5 bg-[#1a1c20] hover:bg-[#2c3038] border border-[#3e434e] text-[#d1d5db] transition"
            title="ランキングを再読み込み"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {latestScore && (
        <form
          onSubmit={handleSubmit}
          className="bg-[#1a1c20] border border-[#e0b868]/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="text-xs tabular-nums">
            <span className="text-[#e0b868] font-bold">
              今回の記録: {latestScore.score.toLocaleString()}
              {scoreUnit}（{latestScore.rankName}）
            </span>
            <p className="text-[#9ca3af] mt-0.5 truncate max-w-md">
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
              className="px-2.5 py-1.5 bg-[#14161a] border border-[#3e434e] text-xs text-[#f7f5eb] focus:outline-none focus:border-[#e0b868] w-32"
            />
            <button
              type="submit"
              disabled={submitting || currentScoreKey === submittedKey}
              className="px-3.5 py-1.5 bg-[#e0b868] hover:bg-[#ebc77e] disabled:bg-[#323640] disabled:text-[#6b7280] text-[#1a1c20] text-xs font-bold transition"
            >
              {currentScoreKey === submittedKey ? '登録済み' : '登録する'}
            </button>
          </div>
        </form>
      )}

      {entries.length === 0 ? (
        <p className="text-xs text-[#9ca3af] py-1">
          まだランキング記録がありません。終局すると記録を登録できます。
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums">
            <thead>
              <tr className="border-b border-[#323640] text-[#9ca3af]">
                <th className="py-1.5 pr-3">順位</th>
                <th className="py-1.5 pr-3">雀士名</th>
                <th className="py-1.5 pr-3">スコア</th>
                <th className="py-1.5 pr-3">詳細</th>
                <th className="py-1.5">日付</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2c3038]">
              {entries.map((entry, idx) => (
                <tr key={entry.id} className="hover:bg-[#1a1c20]/60">
                  <td className="py-1.5 pr-3 font-bold text-[#e0b868]">#{idx + 1}</td>
                  <td className="py-1.5 pr-3 font-bold text-[#f7f5eb]">
                    {entry.player_name}
                  </td>
                  <td className="py-1.5 pr-3 font-bold text-[#f7f5eb]">
                    {entry.score.toLocaleString()}
                    {scoreUnit}{' '}
                    <span className="text-[10px] font-normal text-[#9ca3af]">
                      ({entry.rank_name})
                    </span>
                  </td>
                  <td className="py-1.5 pr-3 text-[#d1d5db] max-w-xs truncate">
                    {entry.detail_summary}
                  </td>
                  <td className="py-1.5 text-[#9ca3af]">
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
