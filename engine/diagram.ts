// Drawings of tools for the first page. They are made like the boards of a lesson, with the same symbols and the same layout, but without an AI and without a voice.
import type { Lesson, Timing } from '../lib/class/types';
import { compose, TOP } from './layout';
import { tool } from './symbols';
import { Talk, type Op } from './talk';

export interface Drawing { name: string; lesson: Lesson; time: Timing[] }

/** Seconds between two things that appear. */
const BEAT = 0.8;
/** What appears together is one beat. Every beat gets a word that nobody hears. */
function drawing(name: string, beats: Op[][]): Drawing {
  const say = beats.map((_, i) => `beat${i}`).join(' ');
  const { lesson } = compose({ title: name, steps: [{ name, say, fresh: true, draw: beats.flatMap((ops, at) => ops.map((op) => ({ ...op, at }))) }] }, 'problem', { code: () => undefined, pic: tool });
  // The name already stands over the board, so the drawing gets the place of its title.
  const step = lesson.steps[0]!;
  const [x, y, w, h] = step.view;
  Object.assign(step, { view: [x, y + TOP - 30, w, h - TOP + 30], draw: step.draw.slice(1) });
  const words = beats.map((_, i) => Math.round((0.5 + i * BEAT) * 100) / 100);
  return { name, lesson, time: [{ start: 0.1, end: words.at(-1)! + 1.6, words }] };
}
/** Beats as a writer writes them, like "box:s S3" and "arrow:p>s photo". */
const beats = (lines: string[][]): Op[][] => lines.map((draw) => Talk.parse({ title: '-', steps: [{ name: '-', say: '-', draw }] }).steps[0]!.draw);

/** Three systems that people really build like this. */
export const examples = (): Drawing[] => [
  drawing('Photo app on AWS', beats([
    ['box:p your phone'], ['box:s S3', 'arrow:p>s photo'], ['box:l Lambda', 'arrow:s>l wakes up'], ['box:d DynamoDB', 'arrow:l>d who and when'], ['box:n SNS', 'arrow:l>n new photo'], ['box:f your friends', 'arrow:n>f tells'],
  ])),
  drawing('Shop on Kubernetes', beats([
    ['box:u browser'], ['box:i Ingress', 'arrow:u>i request'], ['box:s Service', 'arrow:i>s'], ['box:a Pod 1', 'arrow:s>a'], ['box:b Pod 2', 'arrow:s>b'], ['box:p PostgreSQL', 'arrow:a>p', 'arrow:b>p orders'],
  ])),
  drawing('Chat app', beats([
    ['box:r React'], ['box:n Node.js', 'arrow:r>n message'], ['box:d Redis', 'arrow:n>d who is online'], ['box:k Kafka', 'arrow:n>k new message'], ['box:m MongoDB', 'arrow:k>m keeps it'],
  ])),
];

/** The most tools that fit on one board. */
export const MOST = 8;
/** The tools that somebody types, one after the other. missing: those that we have no symbol for. */
export function stack(typed: string[]): Drawing & { missing: string[] } {
  // "#docker" is meant as Docker, and "C#" stays.
  const tools = typed.map((t) => t.replace(/#(?=[\w-])/g, ''));
  const made = drawing('Your stack', tools.map((text, i): Op[] => [{ do: 'box', id: `t${i}`, text }, ...(i ? [{ do: 'arrow' as const, from: `t${i - 1}`, to: `t${i}` }] : [])]));
  return { ...made, missing: [...new Set(tools.filter((t) => !tool(t)))] };
}
