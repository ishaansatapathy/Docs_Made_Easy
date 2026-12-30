import type { Lesson } from './types';

/** RAG as the answer to what breaks: first the simplest thing that works, then its limits, then two phases. */
export const ragProblem: Lesson = {
  doc: 'rag', style: 'problem', end: [0, 750, 1200, 600],
  steps: [
    {
      name: 'The simplest way', view: [0, 0, 1200, 600],
      say: {
        en: 'So forget about RAG for a minute. Let\'s say you have {pdf}a PDF, {user}a user, and {query}a question. What is the simplest thing you can do?',
        hi: ['So abhi ke liye RAG ko bhool jao. Let\'s say aapke paas {pdf}ek PDF hai, {user}ek user hai, and uska {query}ek question hai. So what is the simplest thing you can do?', 'So अभी के लिए RAG को भूल जाओ। Let\'s say आपके पास एक PDF है, एक user है, and उसका एक question है। So what is the simplest thing you can do?'],
      },
      draw: [
        { on: 'pdf', id: 'pdf', icon: 'doc', at: [130, 130], size: 104, text: 'PDF' },
        { on: 'user', id: 'user', icon: 'user', at: [130, 400], size: 104, text: 'User' },
        { on: 'query', id: 'query', box: [230, 366, 160, 68], text: 'Query', size: 31 },
        { text: '"refund policy?"', at: [310, 472], mid: true, ink: 'yellow', size: 28 },
      ],
    },
    {
      name: 'Send everything', view: [0, 0, 1200, 600],
      say: {
        en: 'Take the {in}whole PDF, add {q}the question, and {llm}send it to the LLM. Will it work? {ok}Yes. For ten pages, perfectly fine.',
        hi: ['{in}Poori PDF lo, {q}question saath mein daalo, and {llm}LLM ko de do. Will it work? {ok}Yes, ten pages ke liye bilkul theek hai.', 'पूरी PDF लो, question साथ में डालो, and LLM को दे दो। Will it work? Yes, ten pages के लिए बिल्कुल ठीक है।'],
      },
      draw: [
        { on: 'in', id: 'llm', box: [525, 212, 150, 100] },
        { id: 'pl', arrow: [['pdf', 'r', -22], ['llm', 't']] },
        { on: 'q', id: 'ql', arrow: [['query', 'r'], ['llm', 'b']] },
        { on: 'llm', text: 'LLM', at: [600, 275], size: 38, mid: true },
        { id: 'ans', box: [900, 222, 220, 80], text: 'Answer' },
        { id: 'la', arrow: [['llm', 'r'], ['ans', 'l']] },
        { on: 'ok', id: 'ten', text: '10 pages', at: [210, 160], size: 28, ink: 'green' },
        { id: 'fine', text: 'works', at: [1010, 192], mid: true, size: 30, ink: 'green' },
        { run: ['pl', 'la'] },
      ],
    },
    {
      name: 'Three problems', view: [0, 0, 1200, 600],
      say: {
        en: 'Now make it {big}three thousand pages. Problem one, {p1}it won\'t even fit, the context window is limited. Problem two, {p2}you pay for all those tokens, on every question. And problem three, {p3}too much context, so the answer gets worse.',
        hi: ['Now let\'s say {big}three thousand pages hain. Problem one, {p1}ye fit hi nahi hoga, because context window limited hai. Problem two, {p2}har question par itne saare tokens ka paisa. And problem three, {p3}too much context, so answer hi kharab aata hai.', 'Now let\'s say three thousand pages हैं। Problem one, ये fit ही नहीं होगा, because context window limited है। Problem two, हर question पर इतने सारे tokens का पैसा। And problem three, too much context, so answer ही खराब आता है।'],
      },
      draw: [
        { on: 'big', dim: ['ten', 'fine'], to: 0 },
        { text: '3,000 pages', at: [210, 160], size: 28, ink: 'pink' },
        { on: 'p1', id: 'p1', text: '1.  Context window is limited', at: [690, 410], size: 31, ink: 'pink' },
        { on: 'p2', id: 'p2', text: '2.  You pay for every token', at: [690, 466], size: 31, ink: 'pink' },
        { on: 'p3', id: 'p3', text: '3.  Too much context, worse answer', at: [690, 522], size: 31, ink: 'pink' },
      ],
    },
    {
      name: 'Send less', view: [0, 0, 1200, 600],
      say: {
        en: 'So why are we sending everything, right? {less}Send only the part that matters. {rag}That is RAG, and it has {two}two phases.',
        hi: ['So hum sab kuch bhej hi kyun rahe hain, right? {less}Sirf kaam ka part do. {rag}That is RAG, and it has {two}two phases.', 'So हम सब कुछ भेज ही क्यों रहे हैं, right? सिर्फ़ काम का part दो। That is RAG, and it has two phases.'],
      },
      draw: [
        { on: 'less', dim: ['p1', 'p2', 'p3'], to: 0 },
        { text: 'send only the part that matters', at: [690, 408], size: 32, ink: 'green' },
        { on: 'rag', text: 'RAG', at: [690, 500], size: 60 },
        { on: 'two', text: '1. Indexing', at: [850, 474], size: 30, ink: 'yellow' },
        { text: '2. Retrieval', at: [850, 516], size: 30, ink: 'yellow' },
      ],
    },
    {
      name: 'Indexing', view: [0, 750, 1200, 600],
      say: {
        en: '{one}Phase one, that is indexing. {pdf}Cut the PDF {chunk}into chunks, let\'s say five hundred words each. An {embed}embedding model turns every chunk into a {vec}vector. And what is a vector? Basically a list of numbers. Similar meaning, similar numbers. And all of it goes into a {db}vector database.',
        hi: ['{one}Phase one, that is indexing. Is {pdf}PDF ko {chunk}chunks mein kaat do, let\'s say five hundred words ka ek. So ek {embed}embedding model har chunk ko {vec}vector bana deta hai. Now what is a vector? Basically numbers ki ek list. Similar meaning, similar numbers. And ye sab {db}vector database mein jaata hai.', 'Phase one, that is indexing. इस PDF को chunks में काट दो, let\'s say five hundred words का एक। So एक embedding model हर chunk को vector बना देता है। Now what is a vector? Basically numbers की एक list। Similar meaning, similar numbers. And ये सब vector database में जाता है।'],
      },
      draw: [
        { text: 'RAG', at: [56, 828], size: 60 },
        { on: 'one', text: '1. Indexing', at: [56, 892], size: 30, ink: 'yellow' },
        { on: 'pdf', id: 'pdf2', icon: 'doc', at: [104, 962], size: 78 },
        { on: 'chunk', id: 'k1', box: [240, 912, 130, 30], round: 6 },
        { id: 'k2', box: [240, 947, 130, 30], round: 6 },
        { id: 'k3', box: [240, 982, 130, 30], round: 6 },
        { arrow: [['pdf2', 'r'], ['k2', 'l']] },
        { text: '500 words each', at: [305, 1044], size: 25, mid: true, side: true },
        { on: 'embed', id: 'embed', box: [450, 1050, 190, 104], text: 'Embedding\nmodel', size: 29 },
        { id: 'ke', arrow: [['k2', 'r'], ['embed', 't']] },
        { on: 'vec', text: '[1, 4, 2]', at: [748, 1068], mid: true, size: 28, ink: 'yellow' },
        { on: 'db', id: 'db', icon: 'db', at: [930, 1102], size: 116 },
        { text: 'Vector DB', at: [1004, 1112], size: 30 },
        { id: 'ed', arrow: [['embed', 'r', -22], ['db', 'l', -22]] },
        { run: ['ke', 'ed'] },
      ],
    },
    {
      name: 'Retrieval', view: [0, 750, 1200, 600],
      say: {
        en: '{two}Phase two, that is retrieval. The {user}user\'s question goes through the {same}same embedding model, so now it\'s {qvec}also a vector. Which chunks are closest to it? The database {three}gives you, let\'s say, three.',
        hi: ['{two}Phase two, that is retrieval. {user}User ka question bhi {same}same embedding model se jaata hai, so wo bhi {qvec}ek vector ban gaya. Now iske sabse paas kaun se chunks hain? Database {three}aapko de dega, let\'s say, three.', 'Phase two, that is retrieval. User का question भी same embedding model से जाता है, so वो भी एक vector बन गया। Now इसके सबसे पास कौन से chunks हैं? Database आपको दे देगा, let\'s say, three.'],
      },
      draw: [
        { on: 'two', text: '2. Retrieval', at: [56, 1158], size: 30, ink: 'yellow' },
        { on: 'user', id: 'user2', icon: 'user', at: [104, 1234], size: 78 },
        { id: 'query2', box: [200, 1206, 140, 58], text: 'Query', size: 28 },
        { on: 'same', id: 'qe', arrow: [['query2', 'r', -12], ['embed', 'b']], ink: 'blue' },
        { on: 'qvec', text: '[1, 4, 3]', at: [748, 1160], mid: true, size: 28, ink: 'blue' },
        { id: 'ed2', arrow: [['embed', 'r', 22], ['db', 'l', 22]], ink: 'blue' },
        { run: ['qe', 'ed2'], ink: 'blue' },
        { on: 'three', id: 'llm2', box: [870, 1242, 120, 64], text: 'LLM', size: 31 },
        { id: 'dl', arrow: [['db', 'b'], ['llm2', 't']], ink: 'green' },
        { text: '3 chunks', at: [952, 1204], size: 28, ink: 'green' },
      ],
    },
    {
      name: 'The answer', view: [0, 750, 1200, 600],
      say: {
        en: 'So now the LLM {llm}gets the question and {just}three chunks, not three thousand pages, and you {ans}get your answer. So basically, {all}that is RAG.',
        hi: ['So now LLM ke paas {llm}kya hai? Ek question, and {just}only three chunks, three thousand pages nahi. And aapko {ans}answer mil jaata hai. So basically, {all}that is RAG.', 'So now LLM के पास क्या है? एक question, and only three chunks, three thousand pages नहीं। And आपको answer मिल जाता है। So basically, that is RAG.'],
      },
      draw: [
        { on: 'llm', id: 'ql2', arrow: [['query2', 'r', 16], ['llm2', 'l', -23]] },
        { on: 'just', text: '3 chunks, not 3,000 pages', at: [440, 1306], size: 28, ink: 'green' },
        { on: 'ans', id: 'ans2', box: [1040, 1244, 136, 60], text: 'Answer', size: 29 },
        { id: 'la2', arrow: [['llm2', 'r'], ['ans2', 'l']] },
        { on: 'all', run: ['qe', 'ed2', 'dl', 'la2'], ink: 'green' },
        { ring: 'ans2', ink: 'green' },
      ],
    },
  ],
};
