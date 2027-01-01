// The same thing, explained once more in another way. The page asks this like any other question, so an app that writes the lessons needs to know nothing new.
/** name: on the button. ask: the question, which also stands over the answer. how: what only the writer reads. */
export const WAYS = [
  { name: 'Story', ask: 'This step as a story', how: 'Tell what happened in the step where they stopped once more, as one small story from daily life: people, a place, things that everybody knows. Another picture than the one they have heard. At the end say in one sentence which part of the story is which technical name. Draw the story, with the technical names as notes on it.' },
  { name: 'Code', ask: 'This step in code', how: 'Explain the step where they stopped once more, only with code. Put the lines of a code piece of the source on the board that show it best, and go through them slowly: point at a few lines, say what they do and what comes out. If the source has no code for it, say so in half a sentence and explain with the names of the functions and what goes in and out, drawn as boxes.' },
  { name: 'Diagram', ask: 'This step as a diagram', how: 'Explain the step where they stopped once more, with one diagram that grows: 3 to 7 boxes with arrows that carry names, in the order in which things happen. Then let it run through once from beginning to end. Few words, no story.' },
  { name: 'What if?', ask: 'What if I do this step differently?', how: 'Take the one or two changes to the step where they stopped that a learner would try, or gets wrong most often: leaving it out, another order, another value. Say what happens then, what one sees, and why. Show both on the board: as it is, and what comes out of the change.' },
] as const;
/** What the writer has to know, if the question is one of these. */
export const wayOf = (question: string): string | undefined => WAYS.find((w) => w.ask === question)?.how;
