// Finding the draft's claims in the actual words that were said.
const U: Record<string, number> = {};
const add = (v: number, words: string) => words.split(" ").forEach((w) => (U[w.normalize("NFC")] = v));
add(0, "zero shunya शून्य");
add(0.5, "half aadha aadhi adha adhi आधा आधी અડધી અડધો ardha ardhi अर्धी");
add(1, "one ek एक એક single once onnu oka okati ondu ekta");
add(1.5, "dedh डेढ़ डेढ દોઢ dodh");
add(2, "two do दो be બે don दोन twice double dui rendu eradu dono");
add(2.5, "dhai ढाई અઢી adhi");
add(3, "three teen तीन tin ત્રણ tran thrice moonu mudu mooru");
add(4, "four char chaar चार ચાર naalu nalugu naalku");
add(5, "five paanch panch पांच पाँच પાંચ pach पाच anju aidu paach");
add(6, "six chhe che cheh chhah छह छे છ saha सहा aaru");
add(7, "seven saat सात સાત ezhu edu elu shaat");
add(8, "eight aath आठ આઠ ettu enimidi entu");
add(9, "nine nau नौ નવ nav नऊ");
add(10, "ten das दस દસ daha दहा pathu padi hattu dosh");
add(11, "eleven gyarah ग्यारह અગિયાર"); add(12, "twelve barah बारह બાર"); add(13, "thirteen terah तेरह"); add(14, "fourteen chaudah चौदह ચૌદ");
add(15, "fifteen pandrah pandra पंद्रह પંદર"); add(16, "sixteen solah सोलह"); add(17, "seventeen satrah सत्रह"); add(18, "eighteen atharah अठारह"); add(19, "nineteen unnis उन्नीस");
add(20, "twenty bees बीस વીસ vis"); add(25, "pachees pachis पच्चीस પચીસ"); add(30, "thirty tees तीस ત્રીસ"); add(35, "paintees"); add(40, "forty chalis chalees चालीस ચાલીસ"); add(45, "paintalis");
add(50, "fifty pachas pachaas पचास પચાસ"); add(60, "sixty saath साठ સાઠ"); add(65, "painsath पैंसठ"); add(70, "seventy sattar सत्तर"); add(75, "pachattar pachhattar पचहत्तर"); add(80, "eighty assi अस्सी"); add(90, "ninety nabbe नब्बे");
// 11 to 99 don't follow a pattern in Gujarati or Hindi, so they are listed.
"અગિયાર બાર તેર ચૌદ પંદર સોળ સત્તર અઢાર ઓગણીસ વીસ એકવીસ બાવીસ ત્રેવીસ ચોવીસ પચીસ છવ્વીસ સત્તાવીસ અઠ્ઠાવીસ ઓગણત્રીસ ત્રીસ એકત્રીસ બત્રીસ તેત્રીસ ચોત્રીસ પાંત્રીસ છત્રીસ સાડત્રીસ આડત્રીસ ઓગણચાલીસ ચાલીસ એકતાલીસ બેતાલીસ તેતાલીસ ચુંમાલીસ પિસ્તાલીસ છેતાલીસ સુડતાલીસ અડતાલીસ ઓગણપચાસ પચાસ એકાવન બાવન ત્રેપન ચોપન પંચાવન છપ્પન સત્તાવન અઠ્ઠાવન ઓગણસાઠ સાઠ એકસઠ બાસઠ ત્રેસઠ ચોસઠ પાંસઠ છાસઠ સડસઠ અડસઠ અગણોસિત્તેર સિત્તેર એકોતેર બોતેર તોતેર ચુમોતેર પંચોતેર છોતેર સિત્યોતેર ઇઠ્યોતેર ઓગણાએંસી એંસી એક્યાસી બ્યાસી ત્યાસી ચોર્યાસી પંચાસી છ્યાસી સત્યાસી અઠ્યાસી નેવ્યાસી નેવું એકાણું બાણું ત્રાણું ચોરાણું પંચાણું છન્નું સત્તાણું અઠ્ઠાણું નવ્વાણું".split(" ").forEach((w, i) => add(i + 11, w));
"ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे".split(" ").forEach((w, i) => add(i + 11, w));
add(100, "એકસો एकसौ"); add(200, "બસો दोसौ"); add(150, "દોઢસો डेढ़सौ"); add(300, "ત્રણસો तीनसौ"); add(400, "ચારસો चारसौ"); add(500, "પાંચસો પાચસો पांचसौ पाँचसौ"); add(600, "છસો છસ્સો छहसौ"); add(700, "સાતસો"); add(800, "આઠસો"); add(900, "નવસો");
const POINT = new Set("point decimal પોઈન્ટ પોઇન્ટ પોઈંટ પોઇંટ पॉइंट पॉइन्ट पॉईंट पाइंट दशमलव".split(" ").map((w) => w.normalize("NFC")));
const HUN = new Set("hundred sau सौ સો so शंभर".split(" "));
const THO = new Set("thousand hazaar hazar हज़ार हजार હજાર".split(" "));

const ascii = (s: string) =>
  s.replace(/[०-९૦-૯০-৯௦-௯౦-౯೦-೯]/g, (d) => { const c = d.codePointAt(0)!; return String((c - 0x966) % 0x80); });

export type Tok = { w: string; i: number; e: number };
export function tokens(s: string): Tok[] {
  const out: Tok[] = [];
  for (const m of ascii(s).matchAll(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu)) out.push({ w: m[0].toLowerCase().normalize("NFC"), i: m.index!, e: m.index! + m[0].length });
  return out;
}

/** Every number that could reasonably have been said: "six fifty" gives 650, "chhe sau pachas" gives 650. Generous on purpose. */
export function numbersIn(s: string): Set<number> {
  const out = new Set<number>();
  const t = tokens(s).map((x) => x.w);
  const val = (w?: string) => (w === undefined ? undefined : /^\d/.test(w) ? Number(w) : U[w]);
  for (let i = 0; i < t.length; i++) {
    if (t[i] === "sadhe" || t[i] === "साढ़े" || t[i] === "સાડા") { const v = val(t[i + 1]); if (v) { out.add(v + 0.5); if (HUN.has(t[i + 2])) out.add((v + 0.5) * 100); } }
    let v = val(t[i]);
    if (v === undefined) { if (HUN.has(t[i]) && t[i] !== "so") { out.add(100); const a = val(t[i + 1]); if (POINT.has(t[i + 1])) { const d = val(t[i + 2]); if (d !== undefined) out.add(Number(`100.${d}`)); } else if (a !== undefined && a < 100) { out.add(100 + a); if (POINT.has(t[i + 2])) { const d = val(t[i + 3]); if (d !== undefined) out.add(Number(`${100 + a}.${d}`)); } } } if (THO.has(t[i])) out.add(1000); continue; }
    out.add(v);
    let j = i + 1;
    if (POINT.has(t[j])) {
      let frac = "";
      for (let k = j + 1; k < t.length && k < j + 4; k++) { const d = val(t[k]); if (d === undefined || d > 9 || d % 1) break; frac += d; out.add(Number(`${v}.${frac}`)); }
      const d = val(t[j + 1]); if (d !== undefined) out.add(Number(`${v}.${d}`));
      continue;
    }
    if (THO.has(t[j])) { v *= 1000; out.add(v); j++; const n = val(t[j]); if (n !== undefined && HUN.has(t[j + 1])) { v += n * 100; out.add(v); j += 2; } }
    else if (HUN.has(t[j])) { v *= 100; out.add(v); j++; if (t[j] === "and") j++; }
    else if (v >= 1 && v <= 9 && v % 1 === 0) { // "six fifty", "one twenty five"
      const a = val(t[j]);
      if (a !== undefined && a >= 10 && a < 100) { out.add(v * 100 + a); const b = val(t[j + 1]); if (b !== undefined && b < 10 && a >= 20) out.add(v * 100 + a + b); }
      if (a !== undefined && a < 10 && !/^\d/.test(t[j])) { const b = val(t[j + 1]); if (b !== undefined && b < 10) out.add(v * 100 + a * 10 + b); }
      continue;
    }
    const point = (whole: number, k: number) => { if (!POINT.has(t[k])) return; const d = val(t[k + 1]); if (d !== undefined && d < 100 && d % 1 === 0) out.add(Number(`${whole}.${d}`)); };
    point(v, j);
    const a = val(t[j]);
    if (a !== undefined && v >= 100 && a < 100) point(v + a, j + 1);
    if (a !== undefined && a < 100 && v >= 20) { if (v >= 100 || a < 10) out.add(v + a); const b = val(t[j + 1]); if (v >= 100 && a >= 20 && b !== undefined && b < 10) out.add(v + a + b); }
  }
  return out;
}
export const numsOf = (s: string) => [...ascii(s).matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

/** Where a quote sits in the transcript. Exact words first, then a close match. */
export function locate(quote: string, transcript: string): { start: number; end: number; score: number } | null {
  const q = tokens(quote), t = tokens(transcript);
  if (!q.length || !t.length) return null;
  const n = q.length;
  for (let i = 0; i + n <= t.length; i++) {
    let k = 0;
    while (k < n && t[i + k].w === q[k].w) k++;
    if (k === n) return { start: t[i].i, end: t[i + n - 1].e, score: 1 };
  }
  if (n < 3) return null;
  const bag = new Map<string, number>();
  q.forEach((x) => bag.set(x.w, (bag.get(x.w) || 0) + 1));
  let best = { start: 0, end: 0, score: 0 };
  const win = Math.min(t.length, Math.ceil(n * 1.3));
  for (let i = 0; i + Math.min(n, win) <= t.length; i++) {
    const left = new Map(bag); let hit = 0, a = -1, b = -1;
    for (let k = i; k < Math.min(t.length, i + win); k++) {
      const c = left.get(t[k].w) || 0;
      if (c) { left.set(t[k].w, c - 1); hit++; if (a < 0) a = k; b = k; }
    }
    const score = hit / n;
    if (score > best.score) best = { start: t[a].i, end: t[b].e, score };
  }
  return best.score >= 0.75 ? best : null;
}

const has = (re: RegExp) => (s: string) => re.test(" " + s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}'-]+/gu, " ") + " ");
export const hasNegator = has(/ (no|not|none|never|without|denies|nil|nahi|nahin|nai|nhi|na|mat|nahi[nṁ]?|नहीं|नही|ना|नाही|नको|નથી|ના|ન|નહીં|નહિ|નહી|illa|illai|ledu|kadu|nei|noy|isn't|doesn't|don't|didn't|haven't|hasn't|bina) /u);
export const hasKin = has(/ (mother|father|mom|dad|mummy|papa|maa|ma|mata|pita|pitaji|mataji|bhai|behen|brother|sister|dada|dadi|nana|nani|husband|wife|pati|patni|माँ|मां|पिता|मम्मी|पापा|મમ્મી|પપ્પા|parents?|family) | (પત્ની|પતિ|મમ્મી|પપ્પા|માતા|પિતા|બહેન|સાસુ|સસરા|દાદા|દાદી|पत्नी|पति|माता|पिता|मम्मी|पापा|बहन|सास)\p{L}*/u);
export const hasAllergyTalk = has(/ (allerg\p{L}*|एलर्जी|એલર્જી|elergy|alergy) /u);

/** Frequencies actually spoken in a phrase. */
export function freqCues(s: string): Set<string> {
  const t = " " + ascii(s).toLowerCase().replace(/[.,;:!?|]/g, " ").replace(/\s+/g, " ") + " ";
  const out = new Set<string>();
  const on = (re: RegExp, c: string) => re.test(t) && out.add(c);
  const m = t.match(/ (\d)\s?-\s?(\d)\s?-\s?(\d)(?:\s?-\s?(\d))? /);
  if (m) out.add([m[1], m[2], m[3], m[4]].filter((x) => x !== undefined).join("-"));
  on(/ (bd|b d|bid|twice|do baar|do bar|दो बार|be vaar|be var|બે વાર|બે વખત|બે ટાઈમ|be vakhat|दो वक्त|दो टाइम|दोनदा|2 times|two times|do time|2 baar|2 bar|har 12|every 12) /, "BD");
  on(/ (tds|t d s|tid|thrice|teen baar|teen bar|तीन बार|tran vaar|ત્રણ વાર|ત્રણ વખત|ત્રણ ટાઈમ|tran vakhat|तीन टाइम|तीन वेळा|3 times|three times|teen time|3 baar|3 bar|every 8|har 8|har aath) /, "TDS");
  on(/ (qid|four times|4 times|char baar|chaar baar|चार बार|ચાર વાર|ચાર વખત|every 6|har 6|har chhe) /, "QID");
  on(/ (od|o d|once|ek baar|ek bar|एक बार|ek vaar|એક વાર|એક વખત|દરરોજ|રોજ|daily|rozana|roz|रोज|roj|every day|per day) /, "OD");
  on(/ (hs|bedtime|at night|raat|रात|sote|sone|રાત્રે|રાતે|રાત|raatre|रात्री|night) /, "NIGHT");
  on(/ (subah|morning|सुबह|savare|સવારે|સવાર|सकाळी) /, "MORNING");
  on(/ (shaam|sham|evening|शाम|saanje|સાંજે|સાંજ|संध्याकाळी) /, "EVENING");
  on(/ (dopahar|afternoon|दोपहर|bapore|બપોરે|दुपारी|noon) /, "NOON");
  on(/ (sos|zaroorat|zarurat|jarurat|if needed|when needed|as needed|prn|agar|jab|jarur|ज़रूरत|जरूरत|જરૂર|ત્યારે) /, "SOS");
  on(/ (weekly|once a week|hafte mein ek|hafte me ek|हफ्ते में एक|અઠવાડિયામાં એક|અઠવાડિયે એક|every sunday|per week) /, "WEEKLY");
  return out;
}
/** Does what was said support the written frequency? null means nothing was said either way. */
export function freqAgrees(freq: string, said: Set<string>): boolean | null {
  if (!said.size || !freq) return null;
  const f = freq.toUpperCase();
  const times = timesPerDay(f);
  const pattern = [...said].find((x) => /^\d-/.test(x));
  if (pattern) return timesPerDay(pattern) === times;
  if (said.has("WEEKLY")) return f === "WEEKLY";
  if (f === "WEEKLY") return false;
  const parts = ["MORNING", "NOON", "EVENING", "NIGHT"].filter((x) => said.has(x)).length;
  const ok = new Set<number>();
  if (said.has("BD")) ok.add(2); if (said.has("TDS")) ok.add(3); if (said.has("QID")) ok.add(4);
  if (!ok.size && parts) ok.add(parts);
  if (!ok.size && said.has("OD")) ok.add(1);
  if (f === "SOS") return said.has("SOS") ? true : null;
  if (!ok.size || times === null) return null;
  if (!ok.has(times)) return false;
  // once a day, but at the wrong end of the day
  if (times === 1 && parts === 1) {
    const slot = f === "HS" ? "NIGHT" : ({ "1-0-0": "MORNING", "0-1-0": "NOON", "0-0-1": "NIGHT", "1-0-0-0": "MORNING", "0-1-0-0": "NOON", "0-0-1-0": "EVENING", "0-0-0-1": "NIGHT" } as Record<string, string>)[f];
    const late = (x: string) => (x === "EVENING" ? "NIGHT" : x);
    if (slot && !said.has(slot) && ![...said].some((x) => late(x) === late(slot))) return false;
  }
  return true;
}
export function timesPerDay(freq: string): number | null {
  const f = freq.toUpperCase();
  if (/^\d-\d-\d(-\d)?$/.test(f)) return f.split("-").filter((x) => x !== "0").length;
  const q = f.match(/^Q(\d+)H$/);
  if (q) return Math.round(24 / Number(q[1]));
  return ({ OD: 1, HS: 1, BD: 2, TDS: 3, QID: 4, STAT: 1 } as Record<string, number>)[f] ?? null;
}
export function days(d: string): number | null {
  const m = d.toLowerCase().match(/(\d+(?:\.\d+)?)\s*(day|week|month)/);
  return m ? Number(m[1]) * ({ day: 1, week: 7, month: 30 } as Record<string, number>)[m[2]] : null;
}
