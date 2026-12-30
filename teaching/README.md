# How the lessons are taught

- `hitesh.md`, `piyush.md`: the two ways of building a lesson. The engine gets one of them with the docs.
- `delivery.json`: how they speak, measured from their lectures (pace, pauses, breath, melody). `pipeline/voice.mjs` shapes the AI voices towards these numbers.
- `rhythm.json`: where a teacher would pause, and for how long, learned from the word times of the lectures. `pipeline/pauses.mjs` uses it.

These files hold numbers and descriptions, no recordings.
