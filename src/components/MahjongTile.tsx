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
  size?: 'xxs' | 'xs' | 'sm' | 'md' | 'lg';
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
  xxs: 'w-[16px] h-[23px] mobile-land:w-[17px] mobile-land:h-[24px] sm:w-[24px] sm:h-[34px] text-[9px] sm:text-[10px] rounded-[2px] sm:rounded-[3px]',
  xs: 'w-5 h-7 sm:w-7 sm:h-10 text-[10px] sm:text-xs rounded-[3px] sm:rounded-[4px]',
  sm: 'w-7 h-10 sm:w-9 sm:h-[50px] text-xs sm:text-sm rounded-[4px] sm:rounded-[5px]',
  md: 'w-[23px] h-[34px] sm:w-9 sm:h-[50px] md:w-11 md:h-[60px] lg:w-12 lg:h-[66px] mobile-land:!w-9 mobile-land:!h-[46px] text-xs sm:text-base rounded-[3px] sm:rounded-md',
  lg: 'w-11 h-[60px] sm:w-14 sm:h-[76px] text-base sm:text-lg rounded-lg',
};

const YOKO_SIZE_CLASSES = {
  xxs: 'w-[23px] h-[16px] mobile-land:w-[24px] mobile-land:h-[17px] sm:w-[34px] sm:h-[23px] text-[9px] sm:text-[10px] rounded-[2px] sm:rounded-[3px]',
  xs: 'w-7 h-5 sm:w-10 sm:h-7 text-[10px] sm:text-xs rounded-[3px] sm:rounded-[4px]',
  sm: 'w-10 h-7 sm:w-[50px] sm:h-9 text-xs sm:text-sm rounded-[4px] sm:rounded-[5px]',
  md: 'w-[34px] h-[23px] sm:w-[50px] sm:h-9 md:w-[60px] md:h-11 lg:w-[66px] lg:h-12 mobile-land:!w-[46px] mobile-land:!h-9 text-xs sm:text-base rounded-[3px] sm:rounded-md',
  lg: 'w-[60px] h-11 sm:w-[76px] sm:h-14 text-base sm:text-lg rounded-lg',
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
}) => {
  const sizeClass = isYoko ? YOKO_SIZE_CLASSES[size] : SIZE_CLASSES[size];

  // 非公開の黒牌（裏向き）
  if (tile.isBack) {
    return (
      <button
        type="button"
        disabled={disabled || !onClick}
        onClick={onClick}
        title="非公開の黒牌（不透明牌）"
        className={`relative flex flex-col items-center justify-center select-none border border-slate-700 bg-gradient-to-b from-slate-800 via-slate-900 to-black text-slate-400 shadow-md transition-all duration-150 ${sizeClass} ${
          selected ? '-translate-y-3 ring-2 ring-amber-400 z-10' : ''
        } ${onClick && !disabled ? 'cursor-pointer hover:-translate-y-1' : 'cursor-default'} ${
          isTsumo ? 'ml-2 sm:ml-3' : ''
        } ${className}`}
      >
        <div className="w-[76%] h-[78%] rounded-[3px] border border-slate-600/60 bg-gradient-to-br from-slate-800 to-slate-950 flex items-center justify-center">
          <span className="text-amber-400/80 font-black text-xs sm:text-sm">？</span>
        </div>
        <div className="absolute inset-x-0 -bottom-[3px] h-[3px] bg-slate-950 rounded-b-[4px] pointer-events-none" />
      </button>
    );
  }

  const typeId = tile.typeId;
  const isRed = Boolean(tile.isRed);
  const isGlass = Boolean(tile.isGlass);
  const imgSrc = getTileImagePath(typeId, isRed, 'l', isYoko);
  const tileLabel = typeId >= 0 && typeId < 34 ? TILE_NAMES[typeId] : '牌';

  const baseStyle = isGlass
    ? 'bg-cyan-100/20 backdrop-blur-[2px] border-cyan-200/70 shadow-[0_4px_14px_rgba(34,211,238,0.22),inset_0_1px_4px_rgba(255,255,255,0.6)]'
    : 'bg-white border-stone-300 shadow-[0_2px_4px_rgba(0,0,0,0.45)]';

  return (
    <button
      type="button"
      disabled={disabled || !onClick}
      onClick={onClick}
      title={`${tileLabel}${isRed ? '（赤ドラ）' : ''}${
        isGlass ? '（透明ガラス牌）' : '（黒牌）'
      }`}
      className={`relative flex items-center justify-center select-none border overflow-visible transition-all duration-150 ${sizeClass} ${baseStyle} ${
        selected
          ? '-translate-y-3 ring-2 ring-amber-400 shadow-[0_0_15px_rgba(251,191,36,0.7)] z-10'
          : onClick && !disabled
          ? 'cursor-pointer hover:-translate-y-1.5 hover:ring-1 hover:ring-amber-300/80'
          : 'cursor-default'
      } ${isTsumo ? 'ml-2 sm:ml-3' : ''} ${className}`}
    >
      {!isGlass ? (
        <div className="absolute inset-x-0 -bottom-[3px] h-[3px] rounded-b-[4px] pointer-events-none bg-amber-600/85" />
      ) : (
        <div className="absolute inset-x-0 -bottom-[3px] h-[3px] bg-cyan-400/35 rounded-b-[4px] pointer-events-none" />
      )}

      <img
        src={imgSrc}
        alt={tileLabel}
        draggable={false}
        className={`w-full h-full object-contain rounded-[3px] pointer-events-none select-none ${
          isGlass ? 'opacity-70 mix-blend-screen brightness-110 contrast-125' : ''
        }`}
      />

      {isGlass && (
        <div className="absolute inset-0 rounded-[4px] bg-gradient-to-tr from-transparent via-white/25 to-cyan-200/35 pointer-events-none" />
      )}

      {(isRed || isDora) && (
        <span
          className={`absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border border-black/40 shadow-sm pointer-events-none ${
            isRed ? 'bg-rose-500' : 'bg-amber-400'
          }`}
        />
      )}
    </button>
  );
};
