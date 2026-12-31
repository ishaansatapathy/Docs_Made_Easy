import type { Metadata } from 'next';
import { Docs } from '@/components/Docs';
import { hostOf } from '@/engine/course';
import { isFile } from '@/engine/http';
import { store } from '@/engine/store';

export const metadata: Metadata = { title: 'Your docs: Docs Made Easy' };

export default async function Page(props: PageProps<'/learn'>) {
  const [{ url }, all] = await Promise.all([props.searchParams, store().docs()]);
  // Files that somebody uploaded are nobody else's business.
  const known = all.filter((d) => d.state === 'ready' && !isFile(d)).slice(0, 24).map((d) => ({ id: d.id, title: d.title, host: hostOf(d.url), pages: d.total }));
  return <Docs known={known} {...(typeof url === 'string' && url.trim() ? { link: url.trim() } : {})} />;
}
