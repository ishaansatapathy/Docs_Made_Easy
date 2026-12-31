import type { Metadata } from 'next';
import { Settings } from '@/components/Settings';

export const metadata: Metadata = { title: 'Account: Docs Made Easy', robots: { index: false } };

export default function Page() {
  return <Settings />;
}
