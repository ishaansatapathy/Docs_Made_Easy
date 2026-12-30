export function bare(word: string): string;
export function markOf(word: string): string;
/** Seconds of pause after every word. who: the language and the teacher. */
export function pausesFor(words: string[], who: 'enh' | 'enp' | 'hih' | 'hip', steps?: number): number[];
