import type { Metadata } from 'next';
import { YourAi } from '@/components/YourAi';
import { siteHere } from '@/engine/page';

export const metadata: Metadata = { title: 'Your AI: Docs Made Easy', robots: { index: false } };

export default async function Page() {
  return <YourAi site={await siteHere()} />;
}
