import type { NextRequest } from 'next/server';
import { live, personOf, reply } from '@/engine/http';
import { store } from '@/engine/store';
import type { AppNow } from '@/lib/me';

/** What the connected app of the person is doing. Every page of theirs shows it, so this line stays open for as long as the page is looked at. */
export function GET(req: NextRequest): Promise<Response> {
  return reply(req, async () => {
    const who = await personOf(req);
    return live(req, who ? [`who ${who}`] : [], async (): Promise<AppNow> => {
      const { wishes, passes } = store().people;
      const [app] = who ? await passes.list(who) : [];
      if (!app) return { state: 'none' };
      const { lesson, question, ...now } = await wishes.doing(who!);
      const title = question ?? (lesson ? (await store().lesson(lesson))?.title : undefined);
      return { ...now, app: app.app, ...(title ? { title } : {}) };
    }, (now) => now.state !== 'none');
  });
}
