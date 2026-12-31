# How the lessons are taught

- `hitesh.md`, `piyush.md`, `soft.md`: the ways of building a lesson. The engine gets one of them with the docs. The soft one is our own, it copies nobody.
- `lexicon.json`: small words that each of them likes, for English and Hinglish, and words that none of them ever says.
- `board.json`: how full their boards are: boxes, labels, colours, counted on 299 boards.
- `delivery.json`: how they speak, measured from their lectures (pace, pauses, breath, melody). `pipeline/voice.mjs` shapes the AI voices towards these numbers.
- `rhythm.json`: where a teacher would pause, and for how long, learned from the word times of the lectures. `pipeline/pauses.mjs` uses it.

These files hold numbers and descriptions, no recordings.
