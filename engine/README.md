# The engine

A link or a file goes in, lessons come out: a voice that explains, and a board that draws itself.

1. **Read** (`discover`, `read`, `html`, `markdown`, `github`, `pdf`, `net`): finds every page of the docs in the order of its authors and keeps every block as it is. No AI.
2. **Map** (`ingest`, `map`, `store`): cuts the docs into chapters and short lessons. Every block is in exactly one lesson, and the page shows the count.
3. **Write** (`prompt`, `ai`, `talk`, `write`): an AI gets the blocks of one lesson and one way of teaching from `teaching/`. It gives back what is said, and for every step a list of what is drawn.
4. **Check** (`check`): plain rules, no AI. Is every block taught? Is every number and name from the docs? Can it be spoken and drawn? Mistakes go back to the writer, two times at most.
5. **Draw** (`layout`, `widths`, `timing`): our own code finds the places, so nothing lies on something else. Everything appears on the word that names it.
6. **Speak** (`voice`): recorded only after a click, with the price shown before.
7. **Answer** (`doubt`): a question is looked up in the docs, and the answer is a short lesson from these places, with links to them.

## Commands

- `npm run docs -- <link or file> --map`: reads docs and shows the chapters and lessons
- `npm test`: all tests, without internet and without AI

## Settings

They stand in `.env`, see `.env.example`. A person can always use their own AI key on the page instead. It stays in their browser and is never saved here.

- `AI_COMPANY`: `openai`, `google`, `anthropic`, `openrouter` or `ollama`. Without it there is no "our key" online. In development it is `ollama`, on this computer.
- `AI_KEY`, `AI_MODEL`: the key, and another model than the usual one of this company. With `google` and no `AI_KEY`, `GEMINI_API_KEY` is used.
- `AI_PER_DAY`: how many lessons and answers our key writes on one day
- `VOICE_PER_DAY`: how many voice credits may be spent on one day. Online nothing is recorded without it.
- `ENGINE_DATA`: the folder for the database and the recordings, else `data/`
