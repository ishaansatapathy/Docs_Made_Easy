import type { Item, Lesson } from './types';

const PLATE = 'M64 0A64 64 0 1 1 -64 0A64 64 0 1 1 64 0M41 0A41 41 0 1 1 -41 0A41 41 0 1 1 41 0';
/** Dirty plates from the side, one on the other. */
const PILE = [0, 1, 2, 3, 4].map((i) => `M${-56 + [0, 7, -5, 8, -2][i]!} ${-i * 15}h112c-14 12 -98 12 -112 0`).join('');
const HOUSE = 'M0 100L165 0L330 100V430H0V100';
const TICK = 'M0 0L13 15L40 -20';
const row = (on: string, y: number, story: string, real: string): Item[] => [
  { on, text: story, at: [1430, y], size: 44 },
  { arrow: [[1700, y - 14], [1800, y - 14]] },
  { text: real, at: [1836, y], size: 46, ink: 'green' },
];

/** Why Rust, told as a dinner where somebody has to wash the plates. */
export const rustStory: Lesson = {
  doc: 'rust', style: 'story', end: [-60, -20, 2620, 1290],
  steps: [
    {
      name: 'Dinner', view: [0, 0, 1200, 600],
      say: {
        en: 'Okay so {title}picture a dinner at home. Ten people came over, and now {plates}look at all these plates. Simple question, {who}who is going to wash them?',
        hi: ['Accha {title}ghar pe ek dinner tha. Das log aaye the, aur ab {plates}ye saari plates padi hain. Simple sa question, {who}inko dhoyega kaun?', 'अच्छा घर पे एक dinner था। दस लोग आए थे, और अब ये सारी plates पड़ी हैं। Simple सा question, इनको धोएगा कौन?'],
      },
      draw: [
        { on: 'title', box: [440, 24, 320, 74], text: 'Why Rust?', size: 42 },
        { text: 'story first, code later', at: [800, 70], ink: 'pink', size: 27, side: true },
        { on: 'plates', draw: PLATE, at: [380, 280] },
        { draw: PLATE, at: [600, 280] },
        { draw: PLATE, at: [820, 280] },
        { on: 'who', text: 'who washes all of these?', at: [600, 460], mid: true, ink: 'yellow', size: 42 },
      ],
    },
    {
      name: 'House one', view: [0, 650, 1200, 600],
      say: {
        en: '{h1}House one, everybody {own}washes their own. Super fast. But then {pile}somebody forgets and the plates pile up, or {take}somebody takes your plate while you\'re still eating. {c}That\'s C. You manage the memory yourself.',
        hi: ['{h1}Pehla ghar, yahan pe sab {own}apni plate khud dhote hain. Ekdum fast. But phir {pile}koi bhool gaya aur plates ka dher lag gaya, ya aap abhi kha rahe ho aur {take}koi aapki plate utha le gaya. {c}Ye hai C. Memory aap khud manage karte ho.', 'पहला घर, यहाँ पे सब अपनी plate खुद धोते हैं। एकदम fast। But फिर कोई भूल गया और plates का ढेर लग गया, या आप अभी खा रहे हो और कोई आपकी plate उठा ले गया। ये है C। Memory आप खुद manage करते हो।'],
      },
      draw: [
        { on: 'h1', id: 'h1', draw: HOUSE, at: [40, 690], for: 0.7 },
        { on: 'own', text: 'wash your own', at: [205, 838], mid: true, size: 31 },
        { on: 'pile', draw: PILE, at: [205, 962], for: 0.6 },
        { text: 'forgot!', at: [205, 1022], mid: true, ink: 'pink', size: 31 },
        { on: 'take', text: 'taken too early!', at: [205, 1078], mid: true, ink: 'pink', size: 31 },
        { on: 'c', logo: 'c', at: [205, 1162], size: 54 },
        { text: 'you free the memory', at: [205, 1222], mid: true, ink: 'grey', size: 27 },
      ],
    },
    {
      name: 'House two', view: [0, 650, 1200, 600],
      say: {
        en: '{h2}House two {clean}keeps a cleaner. Nobody has to remember anything, but when the cleaner walks in, {stop}everybody stops and waits. That\'s a {gc}garbage collector. So Java, Go, JavaScript.',
        hi: ['{h2}Doosre ghar ne {clean}ek cleaner rakh liya. Ab kisi ko kuch yaad nahi rakhna, but jab cleaner aata hai, {stop}sabko ruk ke wait karna padta hai. Ye hai {gc}garbage collector. Matlab Java, Go, JavaScript.', 'दूसरे घर ने एक cleaner रख लिया। अब किसी को कुछ याद नहीं रखना, but जब cleaner आता है, सबको रुक के wait करना पड़ता है। ये है garbage collector। मतलब Java, Go, JavaScript।'],
      },
      draw: [
        { on: 'h2', id: 'h2', draw: HOUSE, at: [435, 690], for: 0.7 },
        { on: 'clean', text: 'a cleaner comes', at: [600, 838], mid: true, size: 31 },
        { on: 'stop', text: 'everybody stops\nand waits', at: [600, 950], mid: true, ink: 'pink', size: 33 },
        { on: 'gc', text: 'garbage collector', at: [600, 1222], mid: true, ink: 'grey', size: 27 },
        { logo: 'java', at: [532, 1160], size: 54 },
        { logo: 'go', at: [600, 1161], size: 54 },
        { logo: 'javascript', at: [668, 1162], size: 46 },
      ],
    },
    {
      name: 'House three', view: [0, 650, 1200, 600],
      say: {
        en: 'And {h3}house three has just one rule. {one}Every plate has one owner, and when {leave}the owner leaves the table, that plate gets washed. Want to share it? {lend}Lend it, but it has to come back.',
        hi: ['Aur {h3}teesre ghar mein bas ek rule hai. {one}Har plate ka ek hi owner, aur {leave}owner table se utha, toh plate dhul gayi. Kisi ko deni hai? {lend}De do, but wapas aani chahiye.', 'और तीसरे घर में बस एक rule है। हर plate का एक ही owner, और owner table से उठा, तो plate धुल गई। किसी को देनी है? दे दो, but वापस आनी चाहिए।'],
      },
      draw: [
        { on: 'h3', id: 'h3', draw: HOUSE, at: [830, 690], for: 0.7 },
        { on: 'one', text: '1 plate = 1 owner', at: [995, 838], mid: true, ink: 'green', size: 32 },
        { on: 'leave', text: 'owner leaves: washed', at: [995, 886], mid: true, size: 27 },
        { on: 'lend', text: 'lend it, get it back', at: [995, 932], mid: true, ink: 'blue', size: 27 },
      ],
    },
    {
      name: 'The door', view: [0, 650, 1200, 600],
      say: {
        en: 'And the best part, this rule is {door}checked at the door, before the dinner even starts. Break it, and {no}you\'re not coming in.',
        hi: ['Aur sabse best baat, ye rule {door}gate pe hi check hota hai, dinner start hone se pehle. Rule toda, toh {no}andar hi nahi aaoge.', 'और सबसे best बात, ये rule gate पे ही check होता है, dinner start होने से पहले। Rule तोड़ा, तो अंदर ही नहीं आओगे।'],
      },
      draw: [
        { on: 'door', id: 'door', box: [948, 1010, 94, 110], round: 8, ink: 'yellow' },
        { text: 'checked at the door', at: [995, 990], mid: true, ink: 'yellow', size: 27 },
        { on: 'no', cross: 'door', ink: 'pink' },
      ],
    },
    {
      name: 'Real names', view: [1330, 650, 1200, 600],
      say: {
        en: 'Now the real names. The {m1}plate is memory. The {m2}rule is ownership. {m3}Lending is borrowing. And the one at the door, {m4}that\'s the Rust compiler.',
        hi: ['Ab real naam. {m1}Plate hai memory. {m2}Rule hai ownership. {m3}Plate kisi ko dena hai borrowing. Aur jo gate pe khada hai, {m4}wo hai Rust compiler.', 'अब real नाम। Plate है memory। Rule है ownership। Plate किसी को देना है borrowing। और जो gate पे खड़ा है, वो है Rust compiler।'],
      },
      draw: [
        { text: 'same story, real names', at: [1430, 736], ink: 'pink', size: 31 },
        ...row('m1', 840, 'plate', 'memory'),
        ...row('m2', 940, 'one owner', 'ownership'),
        ...row('m3', 1040, 'lending', 'borrowing'),
        ...row('m4', 1140, 'the door', 'compiler'),
      ],
    },
    {
      name: 'So, why Rust', view: [1330, 0, 1200, 600],
      say: {
        en: 'So {nogc}no cleaner, {fast}as fast as C, and your mistakes are {before}caught before the program even runs. {why}That\'s why Rust.',
        hi: ['Toh {nogc}koi cleaner nahi, {fast}speed C jaisi, aur galti {before}program run hone se pehle hi pakdi gayi. {why}Bas, isliye Rust.', 'तो कोई cleaner नहीं, speed C जैसी, और गलती program run होने से पहले ही पकड़ी गई। बस, इसलिए Rust।'],
      },
      draw: [
        { id: 'rust', text: 'Rust', at: [1430, 180], size: 104 },
        { logo: 'rust', at: [1790, 146], size: 128 },
        { on: 'nogc', draw: TICK, at: [1432, 290], ink: 'green', for: 0.2 },
        { text: 'no garbage collector', at: [1500, 296], size: 39 },
        { on: 'fast', draw: TICK, at: [1432, 380], ink: 'green', for: 0.2 },
        { text: 'as fast as C', at: [1500, 386], size: 39 },
        { on: 'before', draw: TICK, at: [1432, 470], ink: 'green', for: 0.2 },
        { text: 'mistakes caught before it runs', at: [1500, 476], size: 39 },
        { on: 'why', ring: 'rust', ink: 'green' },
        { ring: 'h3', ink: 'green' },
      ],
    },
  ],
};
