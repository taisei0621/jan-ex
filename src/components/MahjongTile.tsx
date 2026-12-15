'use client';

import React from 'react';
import { TileInstance, TileTypeId } from '@/types/mahjong';
import { getTileImagePath, TILE_NAMES } from '@/engine/tiles';

interface MahjongTileProps {
  tile:
    | TileInstance
    | {
        typeId: TileTypeId;
        isWildcard?: boolean;
        isRed?: boolean;
        isGlass?: boolean;
        isBack?: boolean;
        isGold?: boolean;
        isWhitePocchi?: boolean;
      };
  size?: 'xs' | 'sm' | 'md' | 'lg';
  selected?: boolean;
  isTsumo?: boolean;
  isDora?: boolean;
  isYoko?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  substitutedLabel?: string;
}

const SIZE_CLASSES = {
  xs: 'w-6 h-8 sm:w-7 sm:h-9 text-xs rounded-[3px]',
  sm: 'w-8 h-11 text-sm rounded-[4px]',
  md: 'w-10 h-[54px] sm:w-11 sm:h-[60px] text-base rounded-[4px]',
  lg: 'w-12 h-[66px] text-lg rounded-[5px]',
};

const YOKO_SIZE_CLASSES = {
  xs: 'w-8 h-6 sm:w-9 sm:h-7 text-xs rounded-[3px]',
  sm: 'w-11 h-8 text-sm rounded-[4px]',
  md: 'w-[54px] h-10 sm:w-[60px] sm:h-11 text-base rounded-[4px]',
  lg: 'w-[66px] h-12 text-lg rounded-[5px]',
};

export const MahjongTile: React.FC<MahjongTileProps> = ({
  tile,
  size = 'md',
  selected = false,
  isTsumo = false,
  isDora = false,
  isYoko = false,
  onClick,
  disabled = false,
  className = '',
  substitutedLabel,
}) => {
  const sizeClass = isYoko ? YOKO_SIZE_CLASSES[size] : SIZE_CLASSES[size];

  // 非公開の黒牌（裏向き）
  if (tile.isBack) {
    return (
      <button
        type="button"
        disabled={disabled || !onClick}
        onClick={onClick}
        title="非公開の黒牌"
        className={`relative flex items-center justify-center select-none border border-[#4a4e57] bg-[#1f2228] text-[#e0b868] ${sizeClass} ${
          onClick && !disabled ? 'cursor-pointer' : 'cursor-default'
        } ${isTsumo ? 'ml-2' : ''} ${className}`}
      >
        <div className="w-[74%] h-[76%] rounded-[2px] border border-[#3a3e46] bg-[#14161a] flex items-center justify-center">
          <span className="text-[10px] font-bold">？</span>
        </div>
        <div className="absolute inset-x-0 -bottom-[2px] h-[2px] bg-[#0e1013] rounded-b-[3px] pointer-events-none" />
      </button>
    );
  }

  const typeId = tile.typeId;
  const isRed = Boolean(tile.isRed);
  const isGlass = Boolean(tile.isGlass);
  const imgSrc = getTileImagePath(typeId, isRed, 'l', isYoko);
  const tileLabel = typeId >= 0 && typeId < 34 ? TILE_NAMES[typeId] : '牌';

  // 透明牌（ガラス牌）：卓の緑がうっすら透ける半透明ガラス質感 + 白い縁ハイライト
  // 通常牌（不透明）：明るい象牙色 (#f7f5eb)
  const baseStyle = isGlass
    ? 'bg-[rgba(255,255,255,0.35)] border-white/75 shadow-[inset_0_1px_2px_rgba(255,255,255,0.85)]'
    : 'bg-[#f7f5eb] border-[#c8c2b0]';

  return (
    <button
      type="button"
      disabled={disabled || !onClick}
      onClick={onClick}
      title={`${tileLabel}${isRed ? '（赤ドラ）' : ''}${
        isGlass ? '（透明ガラス牌）' : '（黒牌・不透明）'
      }${substitutedLabel ? ` ${substitutedLabel}` : ''}`}
      className={`relative flex items-center justify-center select-none border transition-transform duration-100 ${sizeClass} ${baseStyle} ${
        selected
          ? '-translate-y-2.5 ring-2 ring-[#e0b868] z-10'
          : onClick && !disabled
          ? 'cursor-pointer hover:-translate-y-1'
          : 'cursor-default'
      } ${isTsumo ? 'ml-2 sm:ml-2.5' : ''} ${className}`}
    >
      {/* 牌の底面の厚み */}
      <div
        className={`absolute inset-x-0 -bottom-[2px] h-[2px] rounded-b-[3px] pointer-events-none ${
          isGlass ? 'bg-white/35' : 'bg-[#a8824c]'
        }`}
      />

      {/* 牌の絵柄（透明牌は白地を透過させつつ文字・図柄をくっきり濃く表示） */}
      <img
        src={imgSrc}
        alt={tileLabel}
        draggable={false}
        className={`w-[88%] h-[88%] object-contain rounded-[2px] pointer-events-none select-none ${
          isGlass ? 'mix-blend-multiply contrast-150' : ''
        }`}
      />

      {/* ドラ／赤ドラインジケータ */}
      {(isRed || isDora) && (
        <span
          className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full border border-[#1a1c20] pointer-events-none ${
            isRed ? 'bg-[#b32424]' : 'bg-[#e0b868]'
          }`}
        />
      )}
    </button>
  );
};
