import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: '透雀（すけじゃん）| 透明牌麻雀',
    short_name: '透雀',
    description:
      '4枚中3枚が透明ガラス牌、1枚だけが非公開の黒牌。オンライン対戦対応の透明牌麻雀アプリ。',
    start_url: '/',
    display: 'standalone',
    background_color: '#146c3f',
    theme_color: '#146c3f',
    orientation: 'portrait',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
        purpose: 'any',
      },
    ],
  };
}
