import type { Lesson } from './types';

/** RAG as an open book exam. First the story, then the same picture with the real names. */
export const ragStory: Lesson = {
  doc: 'rag', style: 'story', end: [-60, -20, 1320, 1420],
  steps: [
    {
      name: 'An exam', view: [0, 0, 1200, 600],
      say: {
        en: 'Okay so let\'s just say {title}there is an exam. Now this {student}student has read almost {net}the entire internet, so you {ask}ask him anything, and {ans}he just answers.',
        hi: ['Accha {title}ek exam ka example lete hain. Ye jo {student}student hai na, isne almost {net}poora internet padh rakha hai, aap {ask}kuch bhi poocho, {ans}ye seedha answer de deta hai.', 'अच्छा एक exam का example लेते हैं। ये जो student है ना, इसने almost पूरा internet पढ़ रखा है, आप कुछ भी पूछो, ये सीधा answer दे देता है।'],
      },
      draw: [
        { on: 'title', id: 'title', box: [450, 24, 300, 74], text: 'RAG', size: 42 },
        { text: 'story first, code later', at: [790, 70], ink: 'pink', size: 27, side: true },
        { on: 'student', id: 'student', box: [500, 216, 240, 136], text: 'student', size: 38 },
        { on: 'net', text: 'has read the internet', at: [620, 188], mid: true, ink: 'blue', size: 28 },
        { on: 'ask', id: 'q', box: [60, 236, 230, 96], text: 'question' },
        { id: 'qs', arrow: [['q', 'r'], ['student', 'l']] },
        { on: 'ans', id: 'a', box: [950, 236, 200, 96], text: 'answer' },
        { id: 'sa', arrow: [['student', 'r'], ['a', 'l']] },
      ],
    },
    {
      name: 'He bluffs', view: [0, 0, 1200, 600],
      say: {
        en: 'Now ask him about your {leave}company\'s leave policy. He has never actually read that, right? But he won\'t tell you that. He\'ll just {bluff}go ahead and make something up, with full confidence.',
        hi: ['Ab isse apni {leave}company ki leave policy poocho. Ye toh isne actually kabhi padhi hi nahi, theek hai? But ye bolega nahi. Ye {bluff}apne mann se kuch bhi bana dega, wo bhi poore confidence ke saath.', 'अब इससे अपनी company की leave policy पूछो। ये तो इसने actually कभी पढ़ी ही नहीं, ठीक है? But ये बोलेगा नहीं। ये अपने मन से कुछ भी बना देगा, वो भी पूरे confidence के साथ।'],
      },
      draw: [
        { on: 'leave', text: '"leave policy?"', at: [175, 382], mid: true, ink: 'yellow', size: 31 },
        { on: 'bluff', id: 'red', ring: 'a', ink: 'pink' },
        { id: 'made', text: 'made up!', at: [1050, 390], mid: true, ink: 'pink', size: 35 },
      ],
    },
    {
      name: 'The whole book', view: [0, 0, 1200, 600],
      say: {
        en: 'So okay, {book}give him the book, all three hundred pages. And that works, once. But now a {many}thousand people are asking, and he\'s reading the {slow}whole book again, every single time. That\'s just not going to work.',
        hi: ['Toh theek hai, {book}book de do usko, poore three hundred pages. Ek baar toh chal jayega. But ab {many}hazaar log pooch rahe hain, aur ye {slow}har baar poori book phir se padh raha hai. Aise toh nahi chalega na.', 'तो ठीक है, book दे दो उसको, पूरे three hundred pages। एक बार तो चल जाएगा। But अब हज़ार लोग पूछ रहे हैं, और ये हर बार पूरी book फिर से पढ़ रहा है। ऐसे तो नहीं चलेगा ना।'],
      },
      draw: [
        { on: 'book', id: 'book', box: [760, 440, 250, 120], text: 'your book\n300 pages', size: 31 },
        { id: 'bs', arrow: [['book', 't'], ['student', 'b']] },
        { on: 'many', text: '× 1000 questions', at: [196, 440], mid: true, ink: 'pink', size: 33 },
        { on: 'slow', text: 'all 300 pages, every time', at: [300, 530], ink: 'pink', size: 30 },
      ],
    },
    {
      name: 'Sticky tabs', view: [0, 0, 1200, 600],
      say: {
        en: 'So what do the toppers do in an open book exam? {tabs}Sticky tabs. You just open the {page}right page, read four lines, and {write}write the answer.',
        hi: ['Toh open book exam mein toppers kya karte hain? {tabs}Sticky tabs. {page}Sahi page khola, chaar line padhi, aur {write}answer likh diya.', 'तो open book exam में toppers क्या करते हैं? Sticky tabs। सही page खोला, चार line पढ़ी, और answer लिख दिया।'],
      },
      draw: [
        { on: 'tabs', box: [1010, 450, 42, 17], ink: 'yellow', fill: 'yellow', round: 3 },
        { box: [1010, 476, 42, 17], ink: 'green', fill: 'green', round: 3 },
        { box: [1010, 502, 42, 17], ink: 'blue', fill: 'blue', round: 3 },
        { box: [1010, 528, 42, 17], ink: 'violet', fill: 'violet', round: 3 },
        { on: 'page', text: 'page 42', at: [1072, 512], ink: 'green', size: 29 },
        { on: 'write', dim: ['red', 'made'], to: 0 },
        { ring: 'a', ink: 'green' },
        { text: 'from the book', at: [1050, 390], mid: true, ink: 'green', size: 32 },
      ],
    },
    {
      name: 'Real names', view: [0, 790, 1200, 600],
      say: {
        en: 'And that\'s actually RAG. The {same}same picture, just with the real names. The student is {llm}the LLM. The book is {pdf}your PDF, cut into {chunks}small chunks. And the sticky tabs are {vec}vectors, just some numbers that say what a chunk is about, and they all sit in a {db}vector database.',
        hi: ['Bas, yahi actually RAG hai. {same}Same picture, bas real naam ke saath. Student hai {llm}LLM. Book hai {pdf}aapki PDF, jisko humne {chunks}chhote chhote chunks mein kaat diya. Aur sticky tabs hain {vec}vectors, simply kuch numbers, jo batate hain ki chunk kis baare mein hai, aur ye saare rehte hain {db}vector database mein.', 'बस, यही actually RAG है। Same picture, बस real नाम के साथ। Student है LLM। Book है आपकी PDF, जिसको हमने छोटे छोटे chunks में काट दिया। और sticky tabs हैं vectors, simply कुछ numbers, जो बताते हैं कि chunk किस बारे में है, और ये सारे रहते हैं vector database में।'],
      },
      draw: [
        { on: 'same', text: 'same picture, real names', at: [175, 846], ink: 'pink', size: 27, mid: true, side: true },
        { on: 'llm', id: 'llm', box: [500, 906, 240, 136], text: 'LLM', size: 42 },
        { text: 'the student', at: [620, 880], mid: true, ink: 'grey', size: 26 },
        { on: 'pdf', id: 'pdf', box: [40, 1146, 170, 104], text: 'PDF', size: 38 },
        { text: 'the book', at: [125, 1286], mid: true, ink: 'grey', size: 26 },
        { on: 'chunks', id: 'c1', box: [300, 1128, 120, 38] },
        { id: 'c2', box: [300, 1179, 120, 38] },
        { id: 'c3', box: [300, 1230, 120, 38] },
        { arrow: [['pdf', 'r'], ['c2', 'l']] },
        { text: 'chunks', at: [360, 1304], mid: true, size: 28 },
        { on: 'vec', text: 'vectors', at: [590, 1172], mid: true, ink: 'yellow', size: 36 },
        { text: '[0.2, 0.9, 0.1]', at: [590, 1236], mid: true, ink: 'yellow', size: 28 },
        { on: 'db', id: 'db', box: [760, 1138, 250, 120], text: 'vector\ndatabase', size: 33 },
        { arrow: [['c2', 'r'], ['db', 'l']] },
      ],
    },
    {
      // The three words of the name sit on the three arrows they stand for.
      name: 'One question', view: [0, 790, 1200, 600],
      say: {
        en: 'So now a {q2}question comes in. {r}Retrieval, the closest chunks come out. {a}Augmented, they go to the LLM along with the question. {g}Generation, he writes the answer, and this time it\'s {final}from your own PDF.',
        hi: ['Ab ek {q2}question aaya. {r}Retrieval, sabse paas wale chunks bahar aaye. {a}Augmented, wo question ke saath LLM ke paas gaye. {g}Generation, usne answer likha, aur is baar {final}aapki apni PDF se.', 'अब एक question आया। Retrieval, सबसे पास वाले chunks बाहर आए। Augmented, वो question के साथ LLM के पास गए। Generation, उसने answer लिखा, और इस बार आपकी अपनी PDF से।'],
      },
      draw: [
        { on: 'q2', id: 'q2', box: [60, 926, 230, 96], text: 'question' },
        { id: 'qv', arrow: [['q2', 'b'], ['db', 't', -70]], via: [[175, 1092], [815, 1092]] },
        { on: 'r', id: 'near', arrow: [['db', 't', 60], ['llm', 'b']], via: [[945, 1066], [620, 1066]], ink: 'green' },
        { text: 'Retrieval', at: [965, 1106], ink: 'green', size: 36 },
        { on: 'a', id: 'ql', arrow: [['q2', 'r'], ['llm', 'l']], ink: 'blue' },
        { text: 'Augmented', at: [395, 950], mid: true, ink: 'blue', size: 33 },
        { on: 'g', id: 'a2', box: [950, 926, 200, 96], text: 'answer' },
        { id: 'la', arrow: [['llm', 'r'], ['a2', 'l']], ink: 'yellow' },
        { text: 'Generation', at: [845, 950], mid: true, ink: 'yellow', size: 33 },
        { on: 'final', run: ['qv', 'near', 'la'] },
        { ring: 'a2', ink: 'green' },
        { text: 'from your PDF', at: [1050, 890], mid: true, ink: 'green', size: 32 },
      ],
    },
  ],
};
