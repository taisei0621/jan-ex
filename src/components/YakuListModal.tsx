'use client';

import React from 'react';
import { BookOpen, X } from 'lucide-react';

interface YakuListModalProps {
  open: boolean;
  onClose: () => void;
}

interface YakuEntry {
  name: string;
  han: string;
  condition: string;
}

const YAKU_GROUPS: { title: string; items: YakuEntry[] }[] = [
  {
    title: '1翻',
    items: [
      { name: '立直（リーチ）', han: '1翻', condition: '門前のみ（暗槓は可）' },
      { name: '門前清自摸和', han: '1翻', condition: '門前ツモ和了' },
      { name: '一発', han: '1翻', condition: '立直後1巡以内（鳴きなし）' },
      { name: '断幺九（タンヤオ）', han: '1翻', condition: '2〜8の数牌のみ（食いタンあり）' },
      { name: '平和（ピンフ）', han: '1翻', condition: '門前・4順子・非役牌雀頭・両面待ち' },
      { name: '一盃口', han: '1翻', condition: '門前・同じ順子2組' },
      { name: '役牌（白・發・中）', han: '各1翻', condition: '刻子・槓子' },
      { name: '場風 / 自風', han: '各1翻', condition: '刻子・槓子' },
      { name: '嶺上開花', han: '1翻', condition: 'カン直後の嶺上牌でツモ和了' },
      { name: '槍槓', han: '1翻', condition: '他家の加槓牌でロン和了' },
      { name: '海底撈月 / 河底撈魚', han: '1翻', condition: '最終牌のツモ / 最終捨て牌のロン' },
    ],
  },
  {
    title: '2翻',
    items: [
      { name: 'ダブル立直', han: '2翻', condition: '第1打（鳴きなし）での立直' },
      { name: '七対子', han: '2翻', condition: '門前・対子7組（25符固定）' },
      { name: 'ダブ風（ダブ東など）', han: '2翻', condition: '場風と自風が一致する風牌の刻子' },
      { name: '対々和', han: '2翻', condition: '4面子すべて刻子/槓子' },
      { name: '三暗刻', han: '2翻', condition: '暗刻（暗槓含む）が3組' },
      { name: '三槓子', han: '2翻', condition: '槓子が3組' },
      { name: '三色同刻', han: '2翻', condition: '萬・筒・索で同じ数字の刻子' },
      { name: '小三元', han: '2翻', condition: '三元牌2刻子＋1雀頭' },
      { name: '混老頭', han: '2翻', condition: '1・9・字牌のみ（刻子形）' },
      { name: '三色同順', han: '2翻 (鳴き1翻)', condition: '萬・筒・索で同じ並びの順子' },
      { name: '一気通貫', han: '2翻 (鳴き1翻)', condition: '同色で123・456・789' },
      { name: '混全帯幺九（チャンタ）', han: '2翻 (鳴き1翻)', condition: '全面子と雀頭に1・9・字牌を含む' },
    ],
  },
  {
    title: '3翻〜6翻',
    items: [
      { name: '二盃口', han: '3翻', condition: '門前・一盃口が2組' },
      { name: '純全帯幺九（ジュンチャン）', han: '3翻 (鳴き2翻)', condition: '全面子と雀頭に1・9牌を含む（字牌なし）' },
      { name: '混一色', han: '3翻 (鳴き2翻)', condition: '1種類の数牌＋字牌' },
      { name: '清一色', han: '6翻 (鳴き5翻)', condition: '1種類の数牌のみ' },
    ],
  },
  {
    title: 'ドラ・その他',
    items: [
      { name: 'ドラ', han: '1枚1翻', condition: '表ドラ表示牌の次の牌（※1翻縛りの役にはなりません）' },
      { name: '裏ドラ', han: '1枚1翻', condition: '立直和了時のみ有効' },
    ],
  },
  {
    title: '役満（13翻）／ ダブル役満（26翻）',
    items: [
      { name: '天和 / 地和', han: '役満', condition: '親/子の配牌第1ツモ和了（鳴きなし）' },
      { name: '国士無双', han: '役満 (13面待ちW)', condition: '1・9・字牌全13種＋いずれか1枚' },
      { name: '四暗刻', han: '役満 (単騎W)', condition: '門前で暗刻4組（ロン時のシャンポン不可）' },
      { name: '大三元', han: '役満', condition: '白・發・中すべて刻子/槓子' },
      { name: '小四喜 / 大四喜', han: '役満 / ダブル役満', condition: '風牌3刻子＋雀頭 / 風牌4刻子' },
      { name: '字一色', han: '役満', condition: '字牌のみ' },
      { name: '清老頭', han: '役満', condition: '1・9の数牌のみ' },
      { name: '緑一色', han: '役満', condition: '2・3・4・6・8索と發のみ' },
      { name: '九蓮宝燈', han: '役満 (純正W)', condition: '門前清一色 1112345678999＋同色1枚' },
      { name: '四槓子', han: '役満', condition: '槓子が4組' },
    ],
  },
];

export const YakuListModal: React.FC<YakuListModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88vh] bg-white border border-stone-300 rounded-lg shadow-xl flex flex-col overflow-hidden text-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between bg-stone-50 shrink-0">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#146c3f]" />
            <h3 className="text-sm sm:text-base font-bold">透雀（すけじゃん）役一覧</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 rounded bg-stone-200 hover:bg-stone-300 text-xs font-bold text-stone-800 flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" /> 閉じる
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-4 text-xs">
          <p className="text-[11px] text-stone-600 bg-stone-50 border border-stone-200 rounded px-3 py-2">
            ※ 1翻縛り（ドラ・裏ドラ以外の役が最低1つ必要）・赤ドラなし・切り上げ満貫なし
          </p>

          {YAKU_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1.5">
              <h4 className="text-xs font-bold text-[#146c3f] border-b border-stone-200 pb-1">
                {group.title}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {group.items.map((item) => (
                  <div
                    key={item.name}
                    className="flex items-center justify-between gap-2 bg-stone-50 border border-stone-200 rounded px-2.5 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{item.name}</p>
                      <p className="text-[10px] text-stone-500">{item.condition}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-white border border-stone-300 text-[10px] font-bold text-[#146c3f] shrink-0">
                      {item.han}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
