import { ragProblem } from './rag-problem';
import { ragStory } from './rag-story';
import { rustProblem } from './rust-problem';
import { rustStory } from './rust-story';
import type { Doc, Lang, Lesson, Style } from './types';

export const LESSONS: Record<Doc, Record<Style, Lesson>> = { rust: { story: rustStory, problem: rustProblem }, rag: { story: ragStory, problem: ragProblem } };
export type TrackId = `${Doc}-${Style}-${Lang}`;
export const trackId = (doc: Doc, style: Style, lang: Lang): TrackId => `${doc}-${style}-${lang}`;
