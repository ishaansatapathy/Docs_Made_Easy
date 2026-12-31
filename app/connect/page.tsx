import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Allow } from '@/components/Connect';
import { appOf, Ask } from '@/engine/passes';

export const metadata: Metadata = { title: 'Connect an app: Docs Made Easy', robots: { index: false } };

/** The question of an app: may it work for this person? Without a question the page for the AI says how to connect one. */
export default async function Page(props: PageProps<'/connect'>) {
  const params = await props.searchParams;
  if (params.redirect_uri === undefined && params.client_id === undefined) redirect('/learn/ai');
  const ask = Ask.safeParse(params);
  const app = ask.success ? appOf(ask.data.redirect_uri) : undefined;
  return (
    <>
      <header className="nav"><a className="nav__brand" href="/">Docs Made Easy</a></header>
      <main id="main" className="wrap paper connect">
        {ask.success && app ? <Allow ask={ask.data} app={app} /> : (
          <>
            <h1 className="display">This did not work</h1>
            <p>The app has not told us everything we need, or we do not know it. Nothing was connected. Start again in the app.</p>
            <p><a href="/learn/ai">How to connect</a></p>
          </>
        )}
      </main>
    </>
  );
}
