// A lesson is data: what is said, and what appears on the board on which word.
import type { Ink } from '../ink';

export type Doc = 'rust' | 'rag';
/** The ways of building a lesson. They are described in teaching/. */
export const STYLE_IDS = ['story', 'problem', 'soft'] as const;
export type Style = (typeof STYLE_IDS)[number];
/** What stands in an address or in a note of the browser can be anything. */
export const styleOf = (s: unknown): Style => STYLE_IDS.find((w) => w === s) ?? 'story';
export type Lang = 'en' | 'hi';
export type P = [x: number, y: number];
export type Rect = [x: number, y: number, w: number, h: number];
type Side = 't' | 'r' | 'b' | 'l';
/** A place on the board, or the middle of a side of something that is already there, moved along that side by shift. */
export type At = P | [id: string, side: Side, shift?: number];
export type Icon = 'user' | 'doc' | 'db' | 'spark' | 'terminal' | 'chip' | 'server' | 'browser' | 'cloud' | 'lock' | 'clock' | 'gear' | 'folder' | 'queue' | 'phone' | 'package' | 'bug';
/** The picture of a thing: one of our own, the lines of an icon on a field of 24 by 24, or the real logo of a technology from public/symbols. */
export type Pic = { icon: Icon } | { lines: string[] } | { logo: string; /** How much wider than high it is. */ wide?: number };
/** How wide a picture is. A logo may be wider than high, but not a long line. */
export const picWide = (pic: Pic, high: number): number => high * ('wide' in pic && pic.wide ? Math.min(1.7, pic.wide) : 1);
/** The picture in a box, left of the words. size: that of the letters. */
export const inBox = (pic: Pic, size: number, rows: number): { w: number; h: number } => {
  const h = Math.round(size * (rows > 1 ? 2.2 : 1.85));
  return { w: Math.round(picWide(pic, h)), h };
};
/** The space between them. */
export const NEXT = 14;

type Shape =
  /** pic: stands left of the words. In a box of code: in its corner. */
  | { box: Rect; text?: string; size?: number; fill?: Ink; round?: number; code?: boolean; pic?: Pic }
  | { text: string; at: P; size?: number; mid?: boolean; code?: boolean }
  | { arrow: [from: At, to: At]; via?: P[]; text?: string; dash?: boolean }
  /** A picture with its name under it. letters: the size of the name. level: arrows end at the middle of the picture, not of the picture with its name. */
  | (Pic & { at: P; size?: number; text?: string; letters?: number; level?: boolean })
  /** A free drawing: a path that starts at 0, 0. */
  | { draw: string; at: P; fill?: Ink }
  | { ring: string }
  | { cross: string }
  /** Lights up a part, like a line of code. */
  | { glow: Rect }
  /** A dot runs along these arrows, one after the other. */
  | { run: string[] }
  | { dim: string[]; to: number };

/** on: the {name} in the spoken text it starts with. Left out: right after the thing before. for: seconds. side: a note that a phone leaves out. */
export type Item = Shape & { on?: string; id?: string; ink?: Ink; for?: number; side?: boolean };

export interface Step {
  name: string;
  view: Rect;
  /** {name} marks the word on which something appears, [..] tells the voice how to say it. In Hinglish the second text is what the voice reads: the same words in Devanagari. */
  say: { en: string; hi: [shown: string, voice: string] };
  draw: Item[];
}
export interface Lesson { doc: Doc | 'any'; style: Style; steps: Step[]; /** What is seen at the very end. */ end?: Rect }
export interface Timing { start: number; end: number; words: number[] }

/** Splits a text into words, and finds out in front of which word every mark stands. */
export function read(text: string): { words: string[]; marks: Record<string, number> } {
  const marks: Record<string, number> = {};
  const words: string[] = [];
  for (const raw of text.replace(/\[[^\]]*\]/g, ' ').split(/\s+/).filter(Boolean)) {
    const word = raw.replace(/\{(\w+)\}/g, (_, name: string) => {
      marks[name] = words.length;
      return '';
    });
    if (word) words.push(word);
  }
  return { words, marks };
}
