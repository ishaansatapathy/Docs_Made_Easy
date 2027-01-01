import type { Lang, Style, Timing } from '../lib/class/types';
import type { Speaker } from '../lib/speakers';

export interface Input {
  style: Style;
  lang: Lang;
  /** Who speaks a calm lesson. */
  who?: Speaker;
  /** Our own voices speak every word slower then. */
  slow?: boolean;
  /** shown: the words on the screen. read: what the voice gets. For Hinglish the same words in Devanagari: as many as are shown, or it throws. */
  steps: { shown: string; read: string }[];
}
/** Records a lesson, or takes it from art/raw/voice if it was recorded before. paid: the credits it took now. */
export function record(input: Input): Promise<{ mp3: Buffer; time: Timing[]; paid: number }>;
/** Gives every thought its rest, in front of the breath. less: how much earlier a moment comes after that, in seconds. */
export function rested(all: Int16Array, rests: { last: number; to: number; long: number }[]): { pcm: Buffer; less: (t: number) => number };
/** Whether there is a voice for this way of teaching in this language. */
export function speaks(style: Style, lang: Lang): boolean;
/** About the credits that record() would take for it now. Does not call ElevenLabs. */
export function cost(input: Input): number;
