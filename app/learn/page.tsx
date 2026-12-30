import type { Metadata } from 'next';
import { Start } from '@/components/Start';

export const metadata: Metadata = { title: 'Learn any docs: Docs Made Easy' };

export default async function Page(props: PageProps<'/learn'>) {
  const { url } = await props.searchParams;
  return <Start {...(typeof url === 'string' && url.trim() ? { link: url.trim() } : {})} />;
}
