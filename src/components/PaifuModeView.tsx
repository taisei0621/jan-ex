'use client';

import React, { useEffect, useState } from 'react';
import { History, Trash2 } from 'lucide-react';
import {
  clearPaifuRecords,
  loadPaifuRecords,
  PaifuRoundRecord,
} from '@/lib/paifu';
import { PaifuViewer } from './PaifuViewer';

interface PaifuModeViewProps {
  initialSelectedId?: string | null;
}

export const PaifuModeView: React.FC<PaifuModeViewProps> = ({
  initialSelectedId = null,
}) => {
  const [records, setRecords] = useState<PaifuRoundRecord[]>([]);
  const [selected, setSelected] = useState<PaifuRoundRecord | null>(null);

  useEffect(() => {
    const loaded = loadPaifuRecords();
    setRecords(loaded);
    if (initialSelectedId) {
      const found = loaded.find((r) => r.id === initialSelectedId);
      if (found) setSelected(found);
    } else if (loaded.length > 0) {
      setSelected(loaded[0]);
    }
  }, [initialSelectedId]);

  if (selected) {
    return (
      <div className="h-full overflow-y-auto p-3 sm:p-4 bg-[#edf1ee]">
        <div className="max-w-5xl mx-auto">
          <PaifuViewer record={selected} onClose={() => setSelected(null)} />
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-3 sm:p-6 bg-[#edf1ee]">
      <div className="max-w-4xl mx-auto bg-white border border-stone-300 rounded-lg p-4 sm:p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between border-b border-stone-200 pb-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#146c3f]" />
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              牌譜再生アーカイブ（直近{records.length}局）
            </h2>
          </div>
          {records.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setRecords(clearPaifuRecords());
                setSelected(null);
              }}
              className="px-2.5 py-1 rounded bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-600 text-xs font-bold flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" /> 履歴削除
            </button>
          )}
        </div>

        {records.length === 0 ? (
          <p className="text-xs text-stone-500 py-6 text-center">
            保存された牌譜がまだありません。対局モードで1局終了すると自動で記録されます。
          </p>
        ) : (
          <div className="space-y-2">
            {records.map((rec) => (
              <div
                key={rec.id}
                className="flex flex-wrap items-center justify-between gap-2 bg-stone-50 border border-stone-200 rounded px-3.5 py-2.5 text-xs"
              >
                <div className="tabular-nums">
                  <span className="font-bold text-slate-900">{rec.title}</span>
                  <span className="text-stone-500 ml-2">({rec.steps.length}手)</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(rec)}
                  className="px-3.5 py-1.5 rounded bg-[#146c3f] hover:bg-[#0f5430] text-white font-bold text-xs transition"
                >
                  牌譜を見る
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
