import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/shantell-sans/full.css';
import '@fontsource-variable/hanken-grotesk/index.css';
import '@fontsource/comic-mono/400.css';
import 'lenis/dist/lenis.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Docs Made Easy: any docs, taught on a board',
  description: 'Paste a link to any docs and get them back as short lessons. A voice explains while the diagram draws itself.',
};
export const viewport: Viewport = { themeColor: '#ffffff' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
