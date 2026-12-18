import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '透雀（すけじゃん）| 透明牌麻雀',
  description:
    '全136枚のうち4枚に3枚が透明ガラス牌、1枚だけが非公開の黒牌。オンライン合言葉対戦・CPU戦対応の透明牌麻雀「透雀（すけじゃん）」。',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: '透雀',
  },
  icons: {
    icon: '/icon.svg',
    apple: '/icon.svg',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#146c3f',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body className="antialiased selection:bg-amber-500/30 selection:text-amber-200">
        {children}
      </body>
    </html>
  );
}
