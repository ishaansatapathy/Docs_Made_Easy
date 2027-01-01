// What every teacher says so that one can choose between them: the same thought, each in their own way. Hinglish as it is shown.
// The sounds are public/lesson/hello-<style>-<lang>.mp3, for the voices of the calm lessons hello-<name>-<lang>.mp3. "node --import ./engine/node.mjs pipeline/samples.mjs" makes them with our own voices.
import type { Lang, Style } from './class/types';
import type { Speaker } from './speakers';

export const SAMPLES: Record<Style, Record<Lang, string>> = {
  story: {
    en: 'Think of a tea stall. The first cup takes five minutes. But now the pot is full, so the next ten people get theirs right away. That pot is your cache.',
    hi: 'Ek chai ki dukaan socho. Pehla cup banne me paanch minute lagte hain. Par ab bartan bhara hai, to agle das logon ko turant mil jaati hai. Wahi bartan aapka cache hai.',
  },
  problem: {
    en: 'Let’s take the simple way first. Every time, we ask the database. It works. Then a thousand people come at once, and everybody waits. So where do we keep the answer? In a cache.',
    hi: 'Pehle simple tarika lete hain. Har baar database se pucho. Kaam karta hai. Phir ek saath hazaar log aate hain, aur sab wait karte hain. To answer kahan rakhein? Cache me.',
  },
  soft: {
    en: 'A cache is a small place that remembers. The first answer takes a moment. After that it is already there, and nobody has to wait for it again.',
    hi: 'Cache ek chhoti si jagah hai jo yaad rakhti hai. Pehla jawab thoda time leta hai. Uske baad wo wahin hota hai, aur kisi ko dobara wait nahi karna padta.',
  },
};
export const sampleOf = (who: Style | Speaker, lang: Lang): string => `/lesson/hello-${who}-${lang}.mp3`;
