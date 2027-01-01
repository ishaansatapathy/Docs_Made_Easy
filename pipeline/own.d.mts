import type { Lang, Style } from '../lib/class/types';
import type { Speaker } from '../lib/speakers';

/** The name of our own voice for this way of teaching, if there is one. It costs nothing. who: only for calm lessons. */
export function own(style: Style, lang: Lang, who?: Speaker): string | undefined;
/** Whether our own voices come to us for work, because we cannot reach them. */
export const FAR: boolean;
/** Whether our own voices are running, where we can reach them. */
export function awake(): Promise<boolean>;
