'use client';
import { useState, type ReactNode } from 'react';
import { call, useMyAi, type Trouble } from '@/lib/course';
import { signIn } from './Account';
import { AiForm, forgetAi } from './AiKey';
import { Copy } from './Connect';
import { useHome } from './Shell';

/** What the person writes to their app. The app then writes every lesson that they open. */
export const SAY = 'Write my lessons with Docs Made Easy';
/** Opens the app with these words in it. Only for apps that promise this: https://code.claude.com/docs/en/deep-links */
export const doorTo = (app: string): string | undefined => (app === 'Claude Code' ? `claude-cli://open?q=${encodeURIComponent(SAY)}` : undefined);
/** Claude Code holds one line open for as long as it runs. The others have to ask again and again, and stop after a while. */
export const holds = (app: string): boolean => app === 'Claude Code';
/** A program that has not said its name yet. */
export const nameFor = (app: string): string => (app.startsWith('An app') ? 'the app you connected' : app);

/** Who writes the lessons: an app that the person has, or an AI with a key. */
export function YourAi({ site }: { site: string }) {
  const { me, look, app: doing } = useHome();
  const key = useMyAi();
  const [why, setWhy] = useState('');
  const apps = me.apps ?? [];
  const app = apps[0]?.app;
  const cut = (line: string): void => void call(`/api/connect?app=${line}`, { method: 'DELETE' }).then(look, (e: unknown) => setWhy((e as Trouble).message));
  const door = app && doorTo(app);
  return (
    <div className="page page--slim">
      <h1>Your AI</h1>
      <p className="page__lead">It writes the lessons. You pay nothing to us for that.</p>

      <section className="card">
        <h2>Your own app</h2>
        {app ? (
          <>
            {apps.map((a) => <p key={a.line} className="card__on"><span><b>{a.app}</b> is connected since {new Date(a.since).toLocaleDateString('en', { day: 'numeric', month: 'long' })}.</span><button type="button" className="textlink" onClick={() => cut(a.line)}>Disconnect</button></p>)}
            {key ? <p>It is resting, because you use a key of {key.name}. <button type="button" className="textlink" onClick={forgetAi}>Use {nameFor(app)} instead</button></p> : (
              <>
                {doing?.state === 'there' || doing?.state === 'writing' ? <p>It listens. Open any lesson: it is written there, and appears here by itself.</p> : <ol>
                  <li>Open {nameFor(app)} and write this: <Copy text={SAY} /></li>
                  <li>Open any lesson here. It is written there, and appears here by itself.</li>
                </ol>}
                <p>{holds(app) ? 'It stays connected as long as that window is open. Waiting uses nothing of your plan.' : 'It stops when you open nothing new for ten minutes. Then write the same again.'}</p>
                {door && doing?.state !== 'there' && doing?.state !== 'writing' && <p><a className="btn btn--small door" href={door}>Open {app}</a></p>}
              </>
            )}
          </>
        ) : !me.person ? <p>Sign in first, so that your lessons find you. <button type="button" className="textlink" onClick={signIn}>Sign in</button></p> : <p>Claude, ChatGPT or Codex writes the lessons, and the plan you already have pays for it. No key.</p>}
        <p role="status">{why}</p>
        {me.person && <Ways site={site} open={!app} />}
      </section>

      <section className="card">
        <h2>An AI with a key</h2>
        <p>{key ? <>{key.name} writes your lessons, with {key.model}.</> : 'Lessons start with one click, and you need no app next to it.'}</p>
        <AiForm />
      </section>
    </div>
  );
}

/** How to connect each app. */
function Ways({ site, open }: { site: string; open: boolean }) {
  const door = `${site}/mcp`;
  const local = !site.startsWith('https:');
  const way = (name: string, first: boolean, steps: ReactNode) => <details name="way" open={first}><summary>{name}</summary>{steps}</details>;
  const ways = (
    <div className="ways-in">
      {way('Claude Code', open, (
        <ol>
          <li>Run this in a terminal: <Copy text={`claude mcp add --scope user --transport http docs-made-easy ${door}`} /></li>
          <li>Start <code>claude</code>, type <code>/mcp</code>, choose <b>docs-made-easy</b> and sign in.</li>
        </ol>
      ))}
      {way('Codex and the ChatGPT app on your computer', false, (
        <>
          <p>This works with every ChatGPT plan, also Free and Go.</p>
          <ol>
            <li>Open its settings, then <b>MCP servers</b>, then <b>Add server</b>.</li>
            <li>Choose <b>Streamable HTTP</b> and paste this address: <Copy text={door} /></li>
            <li>Save it, sign in here and allow it.</li>
          </ol>
          <p>Or in a terminal: <Copy text={`codex mcp add docs-made-easy --url ${door}`} /></p>
        </>
      ))}
      {way('Claude app and claude.ai', false, local ? <p>This address is only on this computer, so claude.ai cannot reach it yet.</p> : (
        <ol>
          <li>Open <a href="https://claude.ai/customize/connectors" rel="noreferrer">Connectors</a>, choose <b>Add</b>, then <b>Add custom connector</b>.</li>
          <li>Paste this address: <Copy text={door} /></li>
          <li>Choose <b>Connect</b>, sign in here and allow it.</li>
        </ol>
      ))}
      {way('chatgpt.com', false, local ? <p>This address is only on this computer, so chatgpt.com cannot reach it yet.</p> : <p>This only works with Business, Enterprise and Edu, and an admin has to add it: <a href="https://chatgpt.com/plugins" rel="noreferrer">Plugins</a>, the plus, then <b>Add custom MCP server</b>, with this address: <Copy text={door} /></p>)}
    </div>
  );
  return open ? ways : <details className="ways-more"><summary>Connect another app</summary>{ways}</details>;
}
