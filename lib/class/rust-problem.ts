import type { Lesson } from './types';

const TICK = 'M-20 0L-6 15L22 -20';
const NO = 'M-16 -18L16 16M16 -18L-16 16';

/** Why Rust, built up from one question: who gives the memory back? */
export const rustProblem: Lesson = {
  doc: 'rust', style: 'problem', end: [-40, -30, 2600, 1300],
  steps: [
    {
      name: 'One question', view: [0, 0, 1200, 600],
      say: {
        en: 'So forget Rust for a minute. Let\'s say {prog}you write a program. It {ask}asks for some memory, uses it, and at the end {back}somebody has to give it back, right? So the question is, {who}who?',
        hi: ['So abhi ke liye Rust ko bhool jao. Let\'s say {prog}aapne ek program likha. Usko {ask}memory chahiye, wo usko use karta hai, and end mein {back}kisi ko wapas karni hai, right? So the question is, {who}who?', 'So अभी के लिए Rust को भूल जाओ। Let\'s say आपने एक program लिखा। उसको memory चाहिए, वो उसको use करता है, and end में किसी को वापस करनी है, right? So the question is, who?'],
      },
      draw: [
        { on: 'prog', id: 'prog', icon: 'terminal', at: [190, 230], size: 124, text: 'Program' },
        { on: 'ask', id: 'mem', icon: 'chip', at: [940, 230], size: 124, text: 'Memory' },
        { id: 'take', arrow: [['prog', 'r', -26], ['mem', 'l', -26]], text: 'asks for some' },
        { on: 'back', id: 'back', arrow: [['mem', 'l', 26], ['prog', 'r', 26]], text: 'gives it back' },
        { on: 'who', text: 'who?', at: [565, 440], mid: true, size: 68, ink: 'yellow' },
      ],
    },
    {
      name: 'You do it', view: [0, 700, 1200, 600],
      say: {
        en: '{o1}Option one, you do it. That is C. {malloc}Call malloc, {free}call free, very fast. So what can go wrong? You {leak}forget to free, that is a memory leak. You {uaf}free too early and still use it, that is a crash, or a security hole. In Chrome, {seventy}around seventy percent of the serious security bugs are memory problems.',
        hi: ['{o1}Option one, aap khud karo. That is C. {malloc}Malloc call karo, {free}free call karo, very fast. So what can go wrong? {leak}Free karna bhool gaye, that is a memory leak. {uaf}Jaldi free karke phir usko use kiya, that is a crash, ya security hole. Chrome ke {seventy}around seventy percent serious security bugs memory ke hain.', 'Option one, आप खुद करो। That is C. Malloc call करो, free call करो, very fast. So what can go wrong? Free करना भूल गए, that is a memory leak. जल्दी free करके फिर उसको use किया, that is a crash, या security hole। Chrome के around seventy percent serious security bugs memory के हैं।'],
      },
      draw: [
        { on: 'o1', text: 'Option 1:  you do it', at: [56, 790], size: 38, ink: 'yellow' },
        { logo: 'c', at: [440, 776], size: 54 },
        { on: 'malloc', box: [56, 822, 400, 176], round: 12 },
        { text: 'p = malloc(100);', at: [84, 870], size: 28, code: true },
        { text: 'use(p);', at: [84, 916], size: 28, code: true },
        { on: 'free', text: 'free(p);', at: [84, 962], size: 28, code: true },
        { on: 'leak', text: 'forgot free():  memory leak', at: [520, 862], size: 32, ink: 'pink' },
        { on: 'uaf', text: 'free() too early:  crash, security hole', at: [520, 916], size: 32, ink: 'pink' },
        { on: 'seventy', text: '~70% of Chrome’s serious security bugs', at: [520, 970], size: 32 },
        { logo: 'chrome', at: [1140, 958], size: 44 },
      ],
    },
    {
      name: 'The language does it', view: [0, 700, 1200, 600],
      say: {
        en: '{o2}Option two, the language does it. So Java, Go, JavaScript, they have a {gc}garbage collector, {bar}cleaning while your program runs. Easy for you, but sometimes {pause}your program has to wait.',
        hi: ['{o2}Option two, language khud karegi. So Java, Go, JavaScript, inke paas {gc}garbage collector hai, jo {bar}saath saath cleaning karta hai. Easy hai, but kabhi kabhi {pause}aapke program ko wait karna padta hai.', 'Option two, language खुद करेगी। So Java, Go, JavaScript, इनके पास garbage collector है, जो साथ साथ cleaning करता है। Easy है, but कभी कभी आपके program को wait करना पड़ता है।'],
      },
      draw: [
        { on: 'o2', text: 'Option 2:  the language does it', at: [56, 1086], size: 38, ink: 'yellow' },
        { on: 'gc', text: 'garbage collector', at: [690, 1086], size: 30 },
        { logo: 'java', at: [968, 1072], size: 52 },
        { logo: 'go', at: [1034, 1072], size: 52 },
        { logo: 'javascript', at: [1100, 1074], size: 44 },
        { on: 'bar', box: [56, 1124, 330, 56], text: 'your program', size: 28, round: 8, ink: 'green', fill: 'green' },
        { box: [398, 1124, 96, 56], text: 'GC', size: 28, round: 8, ink: 'pink', fill: 'pink' },
        { box: [506, 1124, 260, 56], round: 8, ink: 'green', fill: 'green' },
        { box: [778, 1124, 96, 56], text: 'GC', size: 28, round: 8, ink: 'pink', fill: 'pink' },
        { box: [886, 1124, 250, 56], round: 8, ink: 'green', fill: 'green' },
        { on: 'pause', text: 'here your program waits', at: [446, 1230], mid: true, size: 31, ink: 'pink' },
      ],
    },
    {
      name: 'Can we have both?', view: [1330, 0, 1200, 600],
      say: {
        en: 'So can we have both? {fast}Fast like C, and {safe}safe like Java? {q}That is exactly the question Rust answers.',
        hi: ['So kya hum dono le sakte hain? {fast}Fast like C, and {safe}safe like Java. {q}Exactly isi question ka answer hai Rust.', 'So क्या हम दोनों ले सकते हैं? Fast like C, and safe like Java. Exactly इसी question का answer है Rust।'],
      },
      draw: [
        { text: 'fast', at: [1960, 110], mid: true, size: 36, ink: 'grey' },
        { text: 'safe', at: [2260, 110], mid: true, size: 36, ink: 'grey' },
        { on: 'fast', logo: 'c', at: [1450, 206], size: 70 },
        { draw: TICK, at: [1960, 206], ink: 'green', for: 0.2 },
        { draw: NO, at: [2260, 206], ink: 'pink', for: 0.2 },
        { on: 'safe', logo: 'java', at: [1450, 314], size: 70 },
        { logo: 'go', at: [1538, 314], size: 70 },
        { logo: 'javascript', at: [1626, 316], size: 60 },
        { draw: 'M-20 0Q-10 -13 0 0T20 0', at: [1960, 316], ink: 'yellow', for: 0.2 },
        { draw: TICK, at: [2260, 316], ink: 'green', for: 0.2 },
        { on: 'q', logo: 'rust', at: [1450, 424], size: 74 },
        { id: 'name', text: 'Rust', at: [1512, 440], size: 44 },
        { id: 'q1', text: '?', at: [1960, 442], mid: true, size: 50, ink: 'yellow' },
        { id: 'q2', text: '?', at: [2260, 442], mid: true, size: 50, ink: 'yellow' },
      ],
    },
    {
      name: 'One owner', view: [1330, 700, 1200, 600],
      say: {
        en: 'And how? One rule, {rule}every value has exactly one owner. So here, {s}first owns this string. Now let\'s say I write {t}let second equals first. Who is the owner now? {move}Second. And what about first? {gone}Gone. Use it, and {err}your code won\'t even compile.',
        hi: ['Kaise? Ek rule, {rule}har ek value ka exactly ek owner. Now yahan par {s}first is string ka owner hai. Let\'s say maine likha, {t}let second equals first. So ab owner kaun hai? {move}Second. And what about first? {gone}Gaya. Agar usko use karoge, so {err}code compile hi nahi hoga.', 'कैसे? एक rule, हर एक value का exactly एक owner। Now यहाँ पर first इस string का owner है। Let\'s say मैंने लिखा, let second equals first. So अब owner कौन है? Second. And what about first? गया। अगर उसको use करोगे, so code compile ही नहीं होगा।'],
      },
      draw: [
        { on: 'rule', text: 'every value has one owner', at: [1390, 782], size: 38, ink: 'yellow' },
        { on: 's', box: [1390, 816, 560, 250], round: 12 },
        { logo: 'rust', at: [1914, 852], size: 44 },
        { text: 'let first = String::from("hi");', at: [1414, 868], size: 27, code: true },
        { id: 'first', box: [2030, 832, 150, 62], text: 'first', size: 30, code: true },
        { id: 'heap', box: [2320, 896, 150, 84], text: '"hi"', size: 34, code: true },
        { id: 'own1', arrow: [['first', 'r'], ['heap', 'l', -16]] },
        { on: 't', text: 'let second = first;', at: [1414, 916], size: 27, code: true },
        { on: 'move', id: 'second', box: [2030, 984, 150, 62], text: 'second', size: 30, ink: 'green', code: true },
        { dim: ['own1'], to: 0 },
        { id: 'own2', arrow: [['second', 'r'], ['heap', 'l', 16]], ink: 'green' },
        { on: 'gone', cross: 'first', ink: 'pink' },
        { on: 'err', text: 'println!("{first}");', at: [1414, 964], size: 27, code: true, ink: 'pink' },
        { text: 'does not compile', at: [1390, 1112], size: 32, ink: 'pink' },
      ],
    },
    {
      name: 'The owner leaves', view: [1330, 700, 1200, 600],
      say: {
        en: 'And when {scope}second goes out of scope, {freed}the memory is freed, right there. You never call free, and there is {nogc}no garbage collector.',
        hi: ['And jaise hi {scope}second scope se bahar gaya, {freed}memory wahin par free ho gayi. Free call karna hi nahi hai, and there is {nogc}no garbage collector.', 'And जैसे ही second scope से बाहर गया, memory वहीं पर free हो गई। Free call करना ही नहीं है, and there is no garbage collector.'],
      },
      draw: [
        { on: 'scope', text: '}   // second leaves', at: [1414, 1024], size: 27, code: true, ink: 'green' },
        { on: 'freed', dim: ['second', 'own2', 'heap'], to: 0.22 },
        { text: 'memory freed', at: [2030, 1112], size: 32, ink: 'green' },
        { on: 'nogc', text: 'no free(), no garbage collector', at: [1390, 1190], size: 36, ink: 'green' },
      ],
    },
    {
      name: 'So, why Rust', view: [1330, 0, 1200, 600],
      say: {
        en: 'So basically, all of this is checked {ct}at compile time, on your laptop, not at two in the night in production. {both}Fast, and safe. That is why Rust.',
        hi: ['So basically ye saari checking {ct}compile time par ho gayi, aapke laptop par, not at two in the night in production. {both}Fast, and safe. That is why Rust.', 'So basically ये सारी checking compile time पर हो गई, आपके laptop पर, not at two in the night in production. Fast, and safe. That is why Rust.'],
      },
      draw: [
        { on: 'ct', text: 'checked at compile time, on your laptop', at: [1420, 540], size: 34, ink: 'green' },
        { on: 'both', dim: ['q1', 'q2'], to: 0 },
        { draw: TICK, at: [1960, 426], ink: 'green', for: 0.2 },
        { draw: TICK, at: [2260, 426], ink: 'green', for: 0.2 },
        { ring: 'name', ink: 'green' },
      ],
    },
  ],
};
