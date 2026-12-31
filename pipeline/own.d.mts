import type { Lang, Style } from '../lib/class/types';

/** The name of our own voice for this way of teaching, if there is one. It costs nothing. */
export function own(style: Style, lang: Lang): string | undefined;
/** Whether our own voices are running. */
export function awake(): Promise<boolean>;
