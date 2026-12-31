import { ragProblem } from './rag-problem';
import { ragStory } from './rag-story';
import { rustProblem } from './rust-problem';
import { rustStory } from './rust-story';
import type { Doc, Lang, Lesson, Style } from './types';

export const LESSONS: Record<Doc, Record<Sample, Lesson>> = { rust: { story: rustStory, problem: rustProblem }, rag: { story: ragStory, problem: ragProblem } };
/** The samples on the first page are made for the two teachers. */
export type Sample = Exclude<Style, 'soft'>;
export type TrackId = `${Doc}-${Sample}-${Lang}`;
export const trackId = (doc: Doc, style: Sample, lang: Lang): TrackId => `${doc}-${style}-${lang}`;
