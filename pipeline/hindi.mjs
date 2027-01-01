// Makes engine/hindi.json: which Hindi words the voices have to know, and how often. Counted in the captions of the two teachers that were made for training the voices, and completed by hand. Single words and numbers only, no sentences.
//   node pipeline/hindi.mjs <folder of the voice lab>
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ALWAYS, bookOf, meant, soundsOf } from '../engine/hindi.ts';

const w = (s) => s.trim().split(/\s+/);
const SMALL = w(`मैं मैंने मुझे मुझको मुझसे मेरा मेरे मेरी हम हमने हमें हमको हमसे हमारा हमारे हमारी आप आपने आपको आपसे आपका आपके आपकी तुम तुमने तुम्हें तुमको तुमसे तुम्हारा तुम्हारे तुम्हारी तू तूने तुझे तेरा तेरे तेरी ये यह इस इसे इसको इसने इसका इसके इसकी इसमें इससे इसपे इसी इन इन्हें इनको इनका इनके इनकी इनमें इनसे इन्होंने इन्हीं वो वह उस उसे उसको उसने उसका उसके उसकी उसमें उससे उसपे उसी उन उन्हें उनको उनका उनके उनकी उनमें उनसे उन्होंने उन्हीं
जो जिस जिसे जिसको जिसने जिसका जिसके जिसकी जिसमें जिससे जिन जिन्हें जिनको जिनका जिनके जिनकी जिनमें जिनसे कौन किस किसे किसको किसने किसका किसके किसकी किसमें किससे किन किनको कोई किसी कुछ सब सबको सबका सबके सबकी सबसे सबने सभी खुद अपना अपने अपनी क्या क्यों कैसे कैसा कैसी कब कहाँ कहीं कितना कितने कितनी किधर कौनसा कौनसी कौनसे जैसा जैसे जैसी ऐसा ऐसे ऐसी वैसा वैसे वैसी इतना इतने इतनी उतना उतने उतनी जितना जितने जितनी यहाँ वहाँ जहाँ यहीं वहीं इधर उधर जिधर यही वही अब तब जब तभी अभी कभी तो भी ही ना नहीं मत हाँ जी और या कि अगर मगर लेकिन पर परंतु बल्कि चाहे ताकि क्योंकि इसलिए हालाँकि वरना यानी मतलब फिर दोबारा
का के की को से में पे तक ने ऊपर नीचे अंदर बाहर आगे पीछे सामने साथ पास दूर बीच बाद पहले बिना लिए तरफ ज़रिए द्वारा अलावा बजाय हिसाब वजह मुताबिक आसपास बारे
है हैं हूँ हो था थे थी थीं होगा होगी होंगे होंगी होना होने होनी होता होते होती हुआ हुए हुई होकर होके
सक सका सके सकी सकूँ सकें सकेगा सकेंगे सकोगे सकता सकते सकती चाहिए चाहता चाहते चाहती चाहा चाहो चाहूँ चाहें चाहोगे चाहूँगा चुका चुके चुकी
एक दो तीन चार पाँच छह छे सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस पच्चीस तीस चालीस पचास साठ सत्तर अस्सी नब्बे सौ हज़ार हज़ारों लाख लाखों करोड़ करोड़ों डेढ़ ढाई सवा दोनों तीनों चारों
बहुत काफ़ी ज़्यादा ज़्यादातर कम सिर्फ़ बस केवल लगभग करीब शायद ज़रूर बिल्कुल बिलकुल एकदम धीरे जल्दी देर अचानक हमेशा रोज़ रोज़ाना अक्सर वापस फटाफट तुरंत चुपचाप आराम अकेला अकेले अकेली वगैरह आदि ठीक सही गलत पता मालूम दरअसल असल असल वाकई सचमुच वाला वाले वाली वालों अरे वाह यार साहब हर कई कुल बाकी चंद दूसरों
आसान मुश्किल ज़रूरी तेज़ भारी खाली साफ आखिरी आख़िर असली नकली बेकार मज़ेदार अजीब अलग बंद चालू तैयार ख़त्म शुरू खुश दुखी लाल सफ़ेद मौजूद काबिल ख़राब ख़ास आम पक्का एकसाथ मशहूर लगातार आजकल दुबारा बढ़िया आपस गायब चर्चा पसंद विशेष जहाँपर वहाँपर यहाँपर जैसेकि फ़िलहाल मसलन आमतौर ख़ासकर ज़रा यूँ क्यूँ जिधर`);
/** They end in ा, े, ी. */
const BENDS = w('खड़ा अच्छा बुरा बड़ा छोटा नया पुराना लंबा ऊँचा नीचा पूरा आधा दूसरा पहला तीसरा चौथा पाँचवाँ सारा थोड़ा सीधा उल्टा टेढ़ा मोटा पतला भरा गीला सूखा ठंडा गरम गंदा सस्ता महँगा ताज़ा पक्का कच्चा सच्चा झूठा प्यारा खुला अगला पिछला धीमा हल्का गहरा चौड़ा काला पीला नीला हरा ज़िंदा मरा टूटा फटा फँसा जुड़ा दोहरा कोरा तीखा मीठा खट्टा कड़वा फीका सा');
const NOUNS = w(`गड़बड़ भैया उंगली बारी वचन घर काम चीज़ बात लोग आदमी औरत बच्चा दोस्त भाई बहन माँ पापा दादी दादा नाना नानी चाचा मम्मी पिता बेटा बेटी लड़का लड़की दिन रात सुबह शाम दोपहर कल आज परसों साल महीना हफ़्ता घंटा समय वक़्त बार जगह रास्ता सड़क गाड़ी दुकान दुकानदार बाज़ार पैसा रुपया रुपए खाना पानी चाय चायवाला दूध चीनी नमक रोटी सब्ज़ी दाल चावल मसाला आटा तेल आग चूल्हा बर्तन गिलास प्याला थाली चम्मच चाकू रसोई रसोइया कमरा दरवाज़ा खिड़की ताला चाबी दीवार छत मेज़ कुर्सी बिस्तर कपड़ा जूता थैला डिब्बा किताब पन्ना कागज़ कलम चिट्ठी लिफ़ाफ़ा नाम सवाल जवाब कारण तरीका तरह कहानी भाषा शब्द वाक्य हिस्सा टुकड़ा ढेर गड्ढा दिमाग दिल हाथ पैर सिर आँख कान मुँह नाक पेट शरीर इंसान जान दुनिया देश शहर गाँव नौकर नौकरी मालिक चौकीदार पहरेदार मेहमान शादी खेल खिलाड़ी फ़र्क फ़ायदा नुकसान गलती दिक्कत परेशानी मुसीबत मदद ज़रूरत इंतज़ार इंतज़ाम इस्तेमाल कोशिश शुरुआत अंत तैयारी याद ध्यान ख़याल भरोसा यकीन डर गुस्सा खुशी मज़ा नींद सपना सच झूठ राज़ निशान रंग शक्ल आवाज़ रोशनी अंधेरा हवा बारिश धूप गर्मी सर्दी पेड़ फूल फल पत्ता नदी समुद्र पहाड़ ज़मीन आसमान सूरज चाँद जानवर कुत्ता बिल्ली मछली चूहा बंदा बंदी मकान मंज़िल इमारत ईंट लकड़ी लोहा सोना चाँदी रस्सी धागा सुई कील हथौड़ा औज़ार पहिया सामान माल बोझ वज़न कीमत दाम उधार कर्ज़ हिसाब खाता ग्राहक मज़दूर मिस्त्री दर्ज़ी डाकिया डाक चोर चोरी नियम कानून आदत हालत हाल हालात ताकत कमज़ोरी कमी मौका मकसद मंशा नतीजा असर सुराग सबूत गवाह पहचान इजाज़त इनकार वादा शर्त सज़ा इनाम कतार भीड़ शोर चुप्पी शांति जवाबदारी ज़िम्मेदारी ज़िम्मा अनुमान अंदाज़ा नाप गिनती जोड़ किनारा कोना बीचोबीच सतह तल गहराई ऊँचाई लंबाई चौड़ाई आकार सूरत मूल जड़ शाखा परत परदा पर्दा छेद दरार पुल नाव जहाज़ सफ़र यात्रा मुसाफ़िर जेब बटुआ तिजोरी अलमारी दराज़ झोला बोरी बाल्टी नल टंकी बिजली तार बत्ती दीया आईना घड़ी चश्मा छाता तकिया कंबल साबुन झाड़ू कचरा कूड़ा धूल मिट्टी रेत पत्थर संदेश ख़बर अख़बार तारीख़ उम्र पीढ़ी रिश्ता परिवार पड़ोसी मोहल्ला गली चौराहा मोड़ दिशा उत्तर मिसाल उदाहरण तुलना बदलाव सुधार इलाज दवाई बीमार बीमारी जाँच खोज तलाश पकौड़ा समोसा मिठाई जलेबी लड्डू हलवाई ढाबा पराठा अचार चटनी नींबू प्याज़ आलू टमाटर अदरक इलायची शरबत लस्सी पत्ती`);
/** Verbs: what stands before -na. */
const CLOSED = w('चाह दिख हो कर देख सुन बोल लिख पढ़ समझ पूछ सोच चल रुक बैठ उठ खोल खुल भेज रख पकड़ छोड़ छूट तोड़ टूट जोड़ जुड़ काट कट बाँध बँध बाँट बँट डाल निकाल निकल मिल ढूँढ खोज सीख भर उतर उतार चढ़ गिर मार मर हार जीत खेल दौड़ भाग कूद बदल बच बेच बिक खरीद माँग ठहर पहुँच लौट घूम मुड़ मोड़ हट बन बिगड़ सुधर सँभाल सँभल उबाल उबल जल पक पीस छान घोल मिट फैल गिन नाप तौल चुन रह कह सह बह लग पड़ झुक रोक टोक ठोक फेंक खींच धकेल छुप छिप बढ़ घट दब डर उड़ उलझ सुलझ अटक लटक भटक चिपक टपक खिसक चमक जाँच परख पलट उलट लपेट समेट घसीट बटोर मान जान पहचान ठान तान टाल पाल ढाल झेल ठेल फिसल सरक झाँक ताक पुकार उभर गुज़र बिखर निपट थक पहन उतर फँस घुस ठूँस परोस तरस बरस छील निगल संभाल संभल काँप नाच हँस रगड़ जकड़ निचोड़ मरोड़ सिकुड़ उखाड़ उखड़ बिछड़ लड़ भिड़ अड़ गढ़ मढ़ बुन चुभ डूब ऊब चूस चख ढक थम जम रम घिस कस बस डस ले');
const OPEN = w('बना चला दिखा सुना समझा सिखा पढ़ा लगा हटा बचा उठा बिठा गिरा जला पका खिला पिला मिला घुमा भगा दौड़ा रुकवा करवा बनवा लिखवा बुला बता सजा फैला पहुँचा लौटा मिटा छुपा छिपा दबा घटा बढ़ा चढ़ा डरा टकरा कमा उड़ा उलझा सुलझा दोहरा खा पा गा ला आ जगा सुला रुला हँसा चिल्ला मुस्कुरा घबरा शरमा अपना ठुकरा धमका चिपका लटका अटका भटका बजा निभा जमा टिका बसा फँसा घुसा चुरा हिला झुका बहा नहा सता बहका');
const ROUND = w('धो सो रो खो बो ढो');
const ODD = w(`किया किए कीजिए कीजिएगा जाना जाने जानी जाता जाते जाती गया गए गई गयी गये जाओ जाए जाएँ जाऊँ जाएगा जाएगी जाएँगे जाओगे जाऊँगा जाइए जाकर जाके जा
देना देने देनी देता देते देती दिया दिए दी दो देगा देगी देंगे दोगे दूँ दूँगा दें दे दीजिए दीजिएगा देकर देके लेना लेने लेनी लेता लेते लेती लिया ली लो लेगा लेगी लेंगे लोगे लूँ लूँगा लें ले लीजिए लीजिएगा लेकर लेके
पीना पीने पीनी पीता पीते पीती पिया पी पियो पिएगा पिएँगे पीकर पीके जीना जीने जीता जीते जिया छूना छूने छूता छूते छुआ छुए छेड़ना छेड़ने छेड़ रहा रहे रही रहूँगा भूल भूलना भूलने भूलता भूलते भूला भूले भूली भूलो जानता जानते जानती चलते होऊँगा हुआ बोलिए देखिए सोचिए समझिए चलिए आइए बताइए`);

const verbs = [
  ...CLOSED.flatMap((v) => ['', 'ना', 'ने', 'नी', 'ता', 'ते', 'ती', 'ा', 'े', 'ी', 'ो', 'ूँ', 'ें', 'ेगा', 'ेगी', 'ेंगे', 'ोगे', 'ूँगा', 'िए', 'िएगा', 'कर', 'के'].map((e) => v + e)),
  ...OPEN.flatMap((v) => ['', 'ना', 'ने', 'नी', 'ता', 'ते', 'ती', 'या', 'ए', 'ई', 'ओ', 'ऊँ', 'एँ', 'एगा', 'एगी', 'एँगे', 'ओगे', 'ऊँगा', 'इए', 'इएगा', 'कर', 'के'].map((e) => v + e)),
  ...ROUND.flatMap((v) => ['', 'ना', 'ने', 'नी', 'ता', 'ते', 'ती', 'या', 'ए', 'ई', 'ओ', 'ऊँ', 'एगा', 'एगी', 'एँगे', 'ओगे', 'कर', 'के'].map((e) => v + e)),
];
const bends = BENDS.flatMap((a) => [a, a.replace(/ा(ँ?)$/, 'े$1'), a.replace(/ा(ँ?)$/, 'ी$1')]);
const nouns = NOUNS.flatMap((n) => (n.endsWith('ा') ? [n, n.replace(/ा$/, 'े'), n.replace(/ा$/, 'ों')] : n.endsWith('ी') ? [n, n.replace(/ी$/, 'ियाँ'), n.replace(/ी$/, 'ियों')] : /[ािीुूेैोौँं]$/.test(n) ? [n] : [n, `${n}ों`, `${n}ें`]));
const NFC = (s) => s.normalize('NFC');
const plain = (s) => s.normalize('NFD').replace(/\u093c/g, '').replace(/ँ/g, 'ं').replace(/यी$/, 'ई').replace(/ये$/, 'ए');
/** By hand comes first: captions leave out dots. */
const right = new Map();
for (const x of [...SMALL, ...ODD, ...bends, ...nouns, ...verbs].map(NFC)) if (!right.has(plain(x))) right.set(plain(x), x);

// What was said.
const lab = join(process.argv[2] ?? '../Docs voice lab', 'data');
const files = [join(lab, 'hitesh-hi.words.json'), join(lab, 'piyush-hi.words.json'), ...readdirSync(join(lab, 'more/words')).filter((f) => f.includes('-hi_')).map((f) => join(lab, 'more/words', f))].filter(existsSync);
const [heard, inner, outer, next] = [{}, {}, {}, [[0, 0, 0], [0, 0, 0], [0, 0, 0]]];
const add = (to, x, n = 1) => (to[x] = (to[x] ?? 0) + n);
for (const f of files) {
  const said = JSON.parse(readFileSync(f, 'utf8')).map((x) => x.w.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '')).filter(Boolean);
  const hindi = said.map((x) => /\p{Script=Devanagari}/u.test(x));
  // Up to three English words in a row belong to a Hindi sentence. More of them are an English one.
  const kind = hindi.map((h, i) => {
    if (h) return 0;
    let [a, b] = [i, i];
    while (a > 0 && !hindi[a - 1]) a--;
    while (b < said.length - 1 && !hindi[b + 1]) b++;
    return b - a < 3 ? 1 : 2;
  });
  said.forEach((x, i) => {
    if (kind[i] === 0) add(heard, NFC(x).replace(/।/g, ''));
    else add(kind[i] === 1 ? inner : outer, x.toLowerCase(),);
    if (i) next[kind[i - 1]][kind[i]]++;
  });
}
const hindi = Object.fromEntries([...right.values()].map((x) => [x, 0]));
for (const [x, n] of Object.entries(heard)) {
  const mine = right.get(plain(x));
  // What is not in the lists above is a mistake of the captions, or an English word in Hindi letters.
  if (mine) hindi[mine] += n;
}
const english = JSON.parse(readFileSync('art/raw/symbols/words.json', 'utf8'));
// How often a word is used in technical English: counted in the guides of the packages that this project uses.
const [tech, all] = [{}, { n: 0 }];
for (const f of readdirSync('node_modules', { recursive: true })) {
  if (!f.endsWith('.md')) continue;
  for (const [x] of readFileSync(join('node_modules', f), 'utf8').replace(/```[^]*?```|`[^`\n]*`|https?:\S+|<[^>]*>/g, ' ').matchAll(/(?<![\p{L}\p{N}_./-])[A-Za-z][a-z]+(?![\p{L}\p{N}_/-])/gu)) add(tech, x.toLowerCase()), all.n++;
}
/** So often it would be said in as many words as the captions have. */
const share = (x) => ((Object.hasOwn(tech, x) ? tech[x] : 0) / all.n) * 11_000;
// English words that look like a Hindi one have to be known, else they would be taken for it. All others are left alone anyway.
const book = bookOf({ hindi, inner, outer, next });
const real = new Set(english);
let more = 0;
// A Hindi word that the captions have written in Latin letters.
for (const said of [inner, outer]) for (const x of Object.keys(said)) if (!real.has(x) && meant(x, book)?.far < 0.3) delete said[x];
for (const x of english) if (/^[a-z]{2,}$/.test(x) && meant(x, book)) (inner[x] = (inner[x] ?? 0) + 0.2 + share(x)), (outer[x] = (outer[x] ?? 0) + 0.2 + share(x)), more++;
// The captions write "hum" and "is" in Latin letters now and then. Inside of Hindi they are hardly ever English.
for (const x of Object.keys(ALWAYS)) inner[x] = 0.02;
const some = (o) => Object.fromEntries(Object.entries(o).filter(([x, n]) => /^[\p{L}']+$/u.test(x) && (n >= 2 || meant(x, book))).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)));
const out = { hindi: Object.fromEntries(Object.entries(hindi).filter(([x]) => soundsOf(x)).sort((a, b) => b[1] - a[1])), inner: some(inner), outer: some(outer), next };
writeFileSync('engine/hindi.json', JSON.stringify(out));
console.log(`${Object.keys(out.hindi).length} Hindi words, ${Object.keys(out.inner).length} and ${Object.keys(out.outer).length} English ones, ${more} only because they look like Hindi.`, next);
