// The voices one can choose from beside the two teachers. All of them read the same calm lesson, so another voice only takes a new recording and never a new lesson.
// The people are made up. id: also the name of the voice in the voice lab, "asha-en" and "asha-hi" (pipeline/own.mjs). Their faces come from art/prompts.json.
/** name: also of the drawn face, public/art/<id>-bust.webp. how: what the voice sounds like. */
export const SPEAKERS = [
  { id: 'asha', name: 'Asha', how: 'Soft and clear', sprite: 'soft-bust', photo: '/people/soft.webp' },
  { id: 'rohan', name: 'Rohan', how: 'Relaxed, like a friend', sprite: 'rohan-bust', photo: '/people/rohan.webp' },
  { id: 'meera', name: 'Meera', how: 'Warm and patient', sprite: 'meera-bust', photo: '/people/meera.webp' },
  { id: 'dada', name: 'Dada ji', how: 'Deep and slow', sprite: 'dada-bust', photo: '/people/dada.webp' },
  { id: 'zoya', name: 'Zoya', how: 'Bright and lively', sprite: 'zoya-bust', photo: '/people/zoya.webp' },
  { id: 'arjan', name: 'Arjan', how: 'Firm and steady', sprite: 'arjan-bust', photo: '/people/arjan.webp' },
] as const;
export type Speaker = (typeof SPEAKERS)[number]['id'];
/** Whoever has not chosen gets the first one. */
export const speakerOf = (x: unknown): Speaker => SPEAKERS.find((s) => s.id === x)?.id ?? 'asha';
