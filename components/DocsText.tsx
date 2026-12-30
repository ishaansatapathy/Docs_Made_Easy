'use client';
import { Fragment, type ReactNode } from 'react';
import type { Block } from '@/engine/types';
import type { DocsText as Text } from '@/lib/course';

/** `code` in a sentence. */
const inline = (text: string): ReactNode => text.split(/(`[^`]+`)/).map((p, i) => (p.length > 2 && p.startsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : p));

function Piece({ block: b }: { block: Block }) {
  if (b.kind === 'code') return <figure>{b.file && <figcaption>{b.file}</figcaption>}<pre tabIndex={0}><code>{b.text}</code></pre></figure>;
  if (b.kind === 'list') {
    const Tag = b.numbered ? 'ol' : 'ul';
    return <Tag>{b.items.map((x, i) => <li key={i}>{inline(x)}</li>)}</Tag>;
  }
  if (b.kind === 'table') return <div className="docs__table" tabIndex={0}><table><tbody>{b.rows.map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k}>{inline(c)}</td>)}</tr>)}</tbody></table></div>;
  if (b.kind === 'image') return b.text ? <p className="docs__image">Picture: {b.text}</p> : null;
  return <p className={b.kind === 'note' ? 'docs__note' : undefined}>{inline(b.text)}</p>;
}

/** The docs themselves, word for word. Beside every piece: the step of the lesson that teaches it. */
export function DocsText({ docs, taught, jump }: { docs: Text; taught?: { id: string; steps: number[]; why?: string }[]; jump: (step: number) => void }) {
  const by = new Map(taught?.map((t) => [t.id, t]));
  let under = '';
  return (
    <div className="docs">
      {docs.pieces.map(({ id, block, path }) => {
        const head = path.at(-1) ?? '';
        const fresh = path.join('/') !== under;
        under = path.join('/');
        const t = by.get(id);
        return (
          <Fragment key={id}>
            {fresh && head && <h3>{inline(head)}</h3>}
            <div className="docs__piece">
              <div className="docs__steps">
                {t?.steps.map((s) => <button key={s} type="button" onClick={() => jump(s)} aria-label={`Play step ${s + 1}`}>{s + 1}</button>)}
                {t && !t.steps.length && t.why && <span>{t.why}</span>}
              </div>
              <div><Piece block={block} /></div>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}
