import type { Lang, Style, Timing } from '../lib/class/types';

export interface Input {
  style: Style;
  lang: Lang;
  /** shown: the words on the screen. read: what the voice gets. For Hinglish the same words in Devanagari: as many as are shown, or it throws. */
  steps: { shown: string; read: string }[];
}
/** Records a lesson, or takes it from art/raw/voice if it was recorded before. paid: the credits it took now. */
export function record(input: Input): Promise<{ mp3: Buffer; time: Timing[]; paid: number }>;
/** Whether there is a voice for this way of teaching in this language. */
export function speaks(style: Style, lang: Lang): boolean;
/** About the credits that record() would take for it now. Does not call ElevenLabs. */
export function cost(input: Input): number;
