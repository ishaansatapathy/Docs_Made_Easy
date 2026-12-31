# The engine

A link or a file goes in, lessons come out: a voice that explains, and a board that draws itself.

1. **Read** (`discover`, `read`, `html`, `markdown`, `github`, `pdf`, `net`): finds every page of the docs in the order of its authors and keeps every block as it is. No AI.
2. **Map** (`ingest`, `map`, `store`): cuts the docs into chapters and short lessons. Every block is in exactly one lesson, and the page shows the count.
3. **Write** (`prompt`, `ai`, `talk`, `write`): an AI gets the blocks of one lesson and one way of teaching from `teaching/`. It gives back what is said, and for every step a list of what is drawn.
4. **Check** (`check`): plain rules, no AI. Is every block taught? Is every number and name from the docs? Can it be spoken and drawn? Mistakes go back to the writer, two times at most.
5. **Draw** (`layout`, `widths`, `timing`): our own code finds the places, so nothing lies on something else. Everything appears on the word that names it.
6. **Speak** (`voice`): our own voices speak it for nothing, whenever somebody has turned the voice on. They run as a program of their own (`VOICE_URL`, the voice lab on this computer while we build), because they need a graphics card. It writes short names the way they are spoken (C, CLI, C++), speaks all sentences at once, listens to itself, says again what came out wrong, and gives the time of every word. If it does not run, there is no voice, and nothing is bought instead.
   Without `VOICE_URL` ElevenLabs speaks. That costs credits: recorded only if somebody has said yes, to this one lesson or to all lessons of the docs. Both show the credits first, and that number is never crossed. The total for docs stands in `voices` in the database.
7. **Answer** (`doubt`): a question is looked up in the docs, and the answer is a short lesson from these places, with links to them.

## What is shared

Reading docs takes no AI. Lessons, voices and answers cost money, so each is made once and then belongs to everybody.

- **Docs**: any link into docs that we have opens them at once, without a look at the website. After a day the changed pages are read behind the scenes. If the website is broken, the saved docs stay.
- **Lessons**: shared only if the checks find nothing wrong and the AI is one that everybody knows (`trusted`, `good` in `write`). All others, and all failures, are only seen by the reader who made them.
- **Answers**: the same question about the same text gets the saved answer (`same`, `answerId` in `doubt`). If the docs change there, it is asked again.
- **Nothing that cost money is ever thrown away.** Only small notes in memory are forgotten, the oldest first (`Recent` in `limits`).

`npm run docs -- --stats` shows how much of it was there already, and which lessons are opened most.

## People

Nobody has to sign in. Whoever does finds their docs, their questions and how far they are on every device.

- **Signing in** (`login`, `app/api/auth`): with Google, by OpenID Connect with PKCE. The signature, the receiver, the time and the nonce of its note are checked. We never see a password.
- **One person, many logins** (`accounts`): if we ever add a second company, it leads to the same account only if it makes sure that the address is theirs. An address that was given to somebody else does not open the old account.
- **A visit** is a secret in a cookie that no script can read. The database only holds its fingerprint.
- **Before signing in** everything stands in the browser, under a number that it has made up. At the first login it moves into the account (`lib/me`).
- **Files** are only for those who uploaded them (`docFor`, `lessonFor` in `http`). For all others they are not there. When the last owner deletes theirs, the file goes with everything made from it.
- **Voice credits** on the public site: only the people in `OWNER_EMAILS` may agree to them.

To switch it on, make a client here and put its two numbers into `.env`: https://console.cloud.google.com/auth/clients, a client of the type "Web application". Redirect address: `<our address>/api/auth/google/callback`

On this computer our address is `http://localhost:5180`.

## The connector

With an own key the person pays a company for its API. With the connector their own app writes the lessons, and their plan there pays. `/learn/ai` tells people how.

- **Claude**: the app, claude.ai and Claude Code, with every plan.
- **ChatGPT and Codex**: the ChatGPT app on the computer, Codex in the editor and in the terminal, with every plan. chatgpt.com only with Business, Enterprise and Edu, or once OpenAI has taken us into its directory.
- **It turns the work around.** We do not ask an AI, the AI asks us: `/mcp` is a server for the Model Context Protocol (`tools`). It has six tools: `open_docs`, `writing_rules`, `get_lesson`, `save_lesson`, `correct_lesson` and `wait_for_lesson`. Reading, cutting, checking and drawing stay here. What we send for one lesson is about 1,000 tokens, and once in a chat 2,000 for the rules.
- **A click on the page reaches the app** (`wishes`). A website cannot start anything in somebody's app. So a click on a lesson, a style or a question puts a wish into the database, and the app takes it over the tool `wait_for_lesson`. The person writes "Write my lessons with Docs Made Easy" there once.
- **Claude Code stays connected** as long as its window is open. It holds one call open for up to two hours, puts it into the background by itself and wakes up when it ends, so waiting uses nothing of the plan. A sign of life every 25 seconds keeps the line from being cut. After twelve hours without a wish it stops.
- **All other apps** have to ask again every 45 seconds (`ENGINE_LISTEN`), because Codex gives up after 60. Every time costs a little, so they stop after ten minutes.
- **The same check** as for every other lesson (`handIn` in `write`), with two corrections at most. Nobody can prove which AI has written it, so only this person gets it.
- **A pass, not a password** (`passes`, `app/api/connect`): the person signs in here and says yes, then the app gets a pass for one hour and one to renew it. This is OAuth 2.1 with PKCE. The database only holds fingerprints. A pass that is used twice ends the whole connection.
- **Only Claude, ChatGPT and apps on the own computer** get an answer (`appOf`). Whoever wants to let in another app adds its address there.
- **On this computer** only programs that run here can reach it. Claude Code: `claude mcp add --scope user --transport http docs-made-easy http://localhost:5180/mcp`, then `/mcp` to sign in. Codex: `codex mcp add docs-made-easy --url http://localhost:5180/mcp`, then `codex mcp login docs-made-easy`. claude.ai and chatgpt.com need a public address with https, and `SITE` has to name it.

## Selling docs

One docs is free for everybody who signs in, more are bought: once, no subscription, no end date. The list stands in `lib/plans`.

- **It is off** until `RAZORPAY_ID` and `RAZORPAY_SECRET` are in `.env`. Then nothing is counted, and everything is free.
- **What counts** (`plans`): docs take a place when the first new lesson or answer from them is ready. What fails costs nothing. Watching what is written already needs no place. The connector counts the same way.
- **Paying** (`pay`, `app/api/plans`): on a page of Razorpay, a Payment Link. None of their code runs on our pages, because the AI keys of the readers are there. We tell them the price, not who the person is.
- **Nobody is believed.** Whoever comes back, and also the webhook, only makes us ask Razorpay how the payment stands. Asked twice, it counts once.
- **Test keys** begin with `rzp_test_`. The page says so, and what was bought with them is worth nothing once the live keys are in. Razorpay allows 30 test links.
- **The webhook** is for people who pay and never come back, and for refunds: `<our address>/api/plans/hook`, with the events `payment_link.paid` and `refund.processed`, and its secret in `RAZORPAY_HOOK`. It cannot reach this computer, here coming back is enough.
- **A refund** is made in the dashboard of Razorpay. If all of the money goes back, the docs go too.
- **A team** pays in any way we agree on: `npm run docs -- --places <email> <number>`.

## Live

Nobody asks "is it ready yet?" again and again. Whoever waits holds one line, and hears every change at once.

- **From the page to us** (`live` in `http`, `useLive` in `lib/course`): lessons, answers, voices, docs that are being read, and what the connected app is doing. As long as something is not finished, the answer stays open, and every change goes out as one line of JSON.
- **When our tools change** the open apps hear it: after a restart they connect again and ask for the tools by themselves, and `connector` in `tools` tells them when the dev server only loads the file again. Claude Code keeps the first instructions of a window, so every tool has to say in its own description when it is needed.
- **Inside of the server** (`news`): whoever changes something says so with `tell`, and whoever waits for it looks again. News is only a nudge. What is true stands in the database, so nothing is lost if a nudge is.
- **If a line ends**, because of a restart, a tunnel or too many lines, the page asks again by itself. A hidden page gives its line back.
- **The next lesson is written while this one is watched**, from its second step on. Writing takes longer than watching, so this saves more time than any faster line.

## Limits

- `limits`: how much new work one visitor may start. Opening what is saved is always free. It trusts the last address in `x-forwarded-for`, so online there has to be a proxy in front.
- `jobs`: at most 8 lessons, 3 docs and 3 voices at the same time, all others wait in line.
- The daily limits stand in the database, so a restart does not reset them.

## When something goes wrong

- **An AI or the voice service is down or hangs**: no answer may take longer than 5 minutes. After 4 failures in a row nobody waits for it any more, and every 30 seconds one request tries again (`Breaker`). Saved lessons work without any AI.
- **The server is stopped in the middle**: files get their name only when they are whole, so there is never half a recording. What was being written is asked for again.
- **The disk is lost**: `ENGINE_BACKUP` names a folder that gets a copy every day, best on another disk. The last 7 days are kept. To go back, stop the server, put `docs-<day>.db` in the place of `data/docs.db`, delete `docs.db-wal` and `docs.db-shm`, and copy `voice/` back.
- **We hear about it**: with `ALERT_URL` a Slack or Discord channel gets a message if there are 5 errors in 5 minutes, if the database does not answer, or if 80% of a daily limit are used (`alert`).
- **Is it well?** `/api/health` says 200 or 503, and how much is running and waiting. An error on our side has a number, in the answer and in the log.

## How much one server carries

Measured on a laptop with 1,000 people who are connected at the same time, each with a page and with their app: 476 MB of memory, 10% of one core while they wait, 9 milliseconds from a click to the app.

With 50 readers who ask without a break: 420 to 510 courses, 490 lessons or 780 parts of a voice a second, the slowest 5% wait 0.14 seconds. The writing of new lessons is what is slow, and the AI decides how slow.

## More than one server

One server and one file are enough for the start. For more servers these parts have to change, and nothing else:

1. `store`: Postgres instead of the file. That is there: put `DATABASE_URL` into `.env` and run `npm run docs -- --move` once. The two databases differ in `db` only, and every test runs on both. A company like Neon makes the copies then, `ENGINE_BACKUP` only copies the recordings.
2. `jobs`: a queue that all servers share. Today two servers could write the same lesson twice.
3. `limits`: the buckets in Redis. Today every server counts alone.
4. `news`: a line between the servers, `LISTEN` and `NOTIFY` of Postgres. Until then a change on another server is noticed after 30 seconds at most.
5. `data/voice`: a file storage with a CDN. The names never change their content, so they can be kept forever.

## Why it is built like this

- **One server, not many small services.** Reading, writing and drawing share the same data. Splitting them makes sense when one of them needs its own machines. The first will be the voice, because it needs a graphics card.
- **A list in the database, not Kafka or RabbitMQ.** A new lesson takes a minute of an AI. Even a thousand of them an hour is nothing for Postgres.
- **What was not used for the longest time is forgotten first (LRU), not what is used least (LFU).** The memory only holds plans of docs, which are made again in milliseconds. LFU helps when memory is short and the favourites never change.
- **A bucket that fills up slowly (token bucket) limits new work, not reading.** Somebody may open 20 new lessons at once, then the pace of a learner is enough. Opening what is saved costs us nothing.
- **Lines that stay open, not WebSockets.** News only goes from us to the page. Plain HTTP goes through every proxy, and needs no second protocol.
- **No program of ours starts Claude or Codex in the background.** The rules of Anthropic do not allow a product to send its requests through the plans of its users. In the connector the person works in their own, unchanged app.

## Commands

- `npm run docs -- --stats`: what was opened, written and saved in the last 30 days
- `npm run docs -- <link or file> --map`: reads docs and shows the chapters and lessons
- `npm run docs -- --give <email>`: puts all docs from the web into the history of this person, even before they have ever signed in
- `npm run docs -- --places <email> <number>`: gives a person more docs
- `npm run docs -- --move`: brings the database of this computer to the server that `DATABASE_URL` names
- `npm test`: all tests, without internet and without AI
- `npm run test:server`: the same on Postgres, which runs inside of the test

## Settings

They stand in `.env`, see `.env.example`. There is no AI key of ours: everybody brings their own AI, with a key or with a connected app. A key stays in the browser and is never saved here. In development Ollama on this computer can be chosen too.

- `VOICE_SOFT`, `VOICE_SOFT_EN`: who speaks the soft lessons. Without it they are silent.
- `VOICE_URL`: where our own voices run. An empty value turns them off.
- `VOICE_PER_DAY`: how many voice credits may be spent on one day. Online nothing is recorded without it.
- `SITE`: our own address online, like `https://example.com`. Logins come back there.
- `ENGINE_DATA`: the folder for the database and the recordings, else `data/`
