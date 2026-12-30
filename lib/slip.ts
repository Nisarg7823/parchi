// Dose instructions come from fixed phrases, never from the AI, so a translation can't change a dose.
import { resolveDrug } from "./formulary";
import { genericOf } from "./checks";
import { qtyWords } from "./fields";
import { numsOf } from "./text";
import type { Letterhead, Med, Visit } from "./types";

type T = { label: string; english: string; m: string; n: string; e: string; r: string; after: string; before: string; with: string; empty: string; bed: string; od: string; sos: string; stat: string; weekly: string; alt: string; every: string; day: string; week: string; month: string; tab: string; cap: string; stop: string };
const t = (s: string): T => { const k = "label english m n e r after before with empty bed od sos stat weekly alt every day week month tab cap stop".split(" "); const v = s.split("|"); if (v.length !== k.length) throw new Error("slip: " + v[0]); return Object.fromEntries(k.map((x, i) => [x, v[i]])) as T; };
export const LANGS = {
  en: t("English|English|morning|afternoon|evening|night|after food|before food|with food|on an empty stomach|at bedtime|once a day|only when needed|once, right now|only ONCE A WEEK|every other day|every {n} hours|days|weeks|months|tablet|capsule|Stop taking"),
  hi: t("हिन्दी|Hindi|सुबह|दोपहर|शाम|रात|खाने के बाद|खाने से पहले|खाने के साथ|खाली पेट|सोते समय|दिन में एक बार|सिर्फ़ ज़रूरत पड़ने पर|अभी तुरंत, एक बार|हफ़्ते में सिर्फ़ एक बार|एक दिन छोड़कर|हर {n} घंटे पर|दिन|हफ़्ते|महीने|गोली|कैप्सूल|यह दवा बंद करें"),
  gu: t("ગુજરાતી|Gujarati|સવારે|બપોરે|સાંજે|રાત્રે|જમ્યા પછી|જમ્યા પહેલાં|જમવા સાથે|ખાલી પેટે|સૂતી વખતે|દિવસમાં એક વાર|ફક્ત જરૂર પડે ત્યારે|હમણાં તરત, એક વાર|અઠવાડિયામાં ફક્ત એક વાર|એક દિવસ છોડીને|દર {n} કલાકે|દિવસ|અઠવાડિયા|મહિના|ગોળી|કેપ્સ્યુલ|આ દવા બંધ કરો"),
  mr: t("मराठी|Marathi|सकाळी|दुपारी|संध्याकाळी|रात्री|जेवणानंतर|जेवणापूर्वी|जेवणासोबत|उपाशी पोटी|झोपताना|दिवसातून एकदा|फक्त गरज असेल तेव्हा|आत्ता लगेच, एकदा|आठवड्यातून फक्त एकदा|एक दिवसाआड|दर {n} तासांनी|दिवस|आठवडे|महिने|गोळी|कॅप्सूल|हे औषध बंद करा"),
  ta: t("தமிழ்|Tamil|காலை|மதியம்|மாலை|இரவு|சாப்பாட்டிற்குப் பின்|சாப்பாட்டிற்கு முன்|சாப்பாட்டுடன்|வெறும் வயிற்றில்|தூங்கும் முன்|ஒரு நாளைக்கு ஒரு முறை|தேவைப்படும்போது மட்டும்|இப்போதே, ஒரு முறை|வாரத்திற்கு ஒரு முறை மட்டும்|ஒரு நாள் விட்டு ஒரு நாள்|{n} மணி நேரத்திற்கு ஒரு முறை|நாட்கள்|வாரங்கள்|மாதங்கள்|மாத்திரை|கேப்சூல்|இந்த மருந்தை நிறுத்தவும்"),
  te: t("తెలుగు|Telugu|ఉదయం|మధ్యాహ్నం|సాయంత్రం|రాత్రి|భోజనం తర్వాత|భోజనానికి ముందు|భోజనంతో పాటు|ఖాళీ కడుపుతో|పడుకునే ముందు|రోజుకు ఒకసారి|అవసరమైనప్పుడు మాత్రమే|ఇప్పుడే, ఒకసారి|వారానికి ఒకసారి మాత్రమే|రోజు విడిచి రోజు|ప్రతి {n} గంటలకు|రోజులు|వారాలు|నెలలు|మాత్ర|క్యాప్సూల్|ఈ మందు ఆపండి"),
  bn: t("বাংলা|Bengali|সকালে|দুপুরে|সন্ধ্যায়|রাতে|খাওয়ার পরে|খাওয়ার আগে|খাবারের সঙ্গে|খালি পেটে|ঘুমানোর আগে|দিনে একবার|শুধু দরকার হলে|এখনই, একবার|সপ্তাহে মাত্র একবার|একদিন অন্তর|প্রতি {n} ঘণ্টায়|দিন|সপ্তাহ|মাস|ট্যাবলেট|ক্যাপসুল|এই ওষুধ বন্ধ করুন"),
  kn: t("ಕನ್ನಡ|Kannada|ಬೆಳಿಗ್ಗೆ|ಮಧ್ಯಾಹ್ನ|ಸಂಜೆ|ರಾತ್ರಿ|ಊಟದ ನಂತರ|ಊಟದ ಮೊದಲು|ಊಟದ ಜೊತೆ|ಖಾಲಿ ಹೊಟ್ಟೆಯಲ್ಲಿ|ಮಲಗುವ ಮುನ್ನ|ದಿನಕ್ಕೆ ಒಮ್ಮೆ|ಅಗತ್ಯವಿದ್ದಾಗ ಮಾತ್ರ|ಈಗಲೇ, ಒಮ್ಮೆ|ವಾರಕ್ಕೆ ಒಮ್ಮೆ ಮಾತ್ರ|ದಿನ ಬಿಟ್ಟು ದಿನ|ಪ್ರತಿ {n} ಗಂಟೆಗೆ|ದಿನಗಳು|ವಾರಗಳು|ತಿಂಗಳುಗಳು|ಮಾತ್ರೆ|ಕ್ಯಾಪ್ಸುಲ್|ಈ ಔಷಧಿ ನಿಲ್ಲಿಸಿ"),
};
export type Lang = keyof typeof LANGS;

export function whenWords(freq: string, lang: Lang): string {
  const L = LANGS[lang], f = freq.toUpperCase();
  const p = f.match(/^(\d)-(\d)-(\d)(?:-(\d))?$/);
  if (p) {
    const slots = p[4] !== undefined ? [L.m, L.n, L.e, L.r] : [L.m, L.n, L.r];
    const q = p.slice(1).filter((x) => x !== undefined), nz = q.filter((x) => x !== "0"), same = nz.every((x) => x === "1");
    return slots.map((s, i) => (q[i] === "0" ? "" : same ? s : `${s} ${q[i]}`)).filter(Boolean).join(", ");
  }
  const q = f.match(/^Q(\d+)H$/);
  if (q) return L.every.replace("{n}", q[1]);
  return ({ OD: L.od, BD: `${L.m}, ${L.r}`, TDS: `${L.m}, ${L.n}, ${L.r}`, QID: `${L.m}, ${L.n}, ${L.e}, ${L.r}`, HS: L.bed, SOS: L.sos, STAT: L.stat, WEEKLY: L.weekly, ALT: L.alt } as Record<string, string>)[f] ?? freq;
}
/** Doses at morning, noon, evening, night; null when the medicine isn't taken by the clock. */
export function slots(freq: string): number[] | null {
  const f = freq.toUpperCase(), p = f.match(/^(\d)-(\d)-(\d)(?:-(\d))?$/);
  if (p) return p[4] !== undefined ? [+p[1], +p[2], +p[3], +p[4]] : [+p[1], +p[2], 0, +p[3]];
  return ({ BD: [1, 0, 0, 1], TDS: [1, 1, 0, 1], QID: [1, 1, 1, 1], HS: [0, 0, 0, 1] } as Record<string, number[]>)[f] ?? null;
}
export const fromSlots = (s: number[]) => (s.every((x) => !x) ? "" : s[2] ? s.join("-") : [s[0], s[1], s[3]].join("-"));

export function howLong(d: string, lang: Lang): string {
  const m = d.match(/^(\d+(?:\.\d+)?)\s*(day|week|month)s?$/i);
  if (!m || lang === "en") return d;
  return `${m[1]} ${LANGS[lang][m[2].toLowerCase() as "day" | "week" | "month"]}`;
}
export function instruction(m: Med, lang: Lang): string {
  const L = LANGS[lang];
  if (m.action === "stop") return L.stop;
  const q = qtyWords(m.qty), qty = lang === "en" ? q : q.replace(/\btablets?\b/i, L.tab).replace(/\bcapsules?\b/i, L.cap);
  const tm = ({ "after food": L.after, "before food": L.before, "with food": L.with, "empty stomach": L.empty, bedtime: L.bed } as Record<string, string>)[m.timing] || "";
  return [qty, whenWords(m.freq, lang), m.freq === "HS" && m.timing === "bedtime" ? "" : tm, howLong(m.duration, lang)].filter(Boolean).join(", ");
}
export function drugTitle(m: Med) {
  const g = genericOf(m), hit = resolveDrug(m.brand) || resolveDrug(m.heard);
  const generic = resolveDrug(g) || hit ? g : m.generic || m.heard;
  const b = m.brand || (hit?.brand ? hit.name : "");
  return { generic: (generic || b || m.heard).toUpperCase(), strength: m.strength || hit?.fixed || "", brand: b && b.toLowerCase() !== generic.toLowerCase() ? b.replace(/\b\w/g, (c) => c.toUpperCase()) : "", form: m.form };
}
const bySec = (v: Visit, s: string) => v.lines.filter((l) => l.section === s);
export const lineText = (l: Visit["lines"][number]) => (l.status === "denied" && !/^(no|not|denies)\b/i.test(l.text) ? `No ${l.text[0]?.toLowerCase()}${l.text.slice(1)}` : l.status === "unsure" && !/\?|likely|prob|r\/o|rule out|suspect/i.test(l.text) ? `? ${l.text}` : l.text);
export const allergyText = (v: Visit) => bySec(v, "allergy").map(lineText).join(", ") || "Not recorded";

/** Translated lines are used only if every number survived. */
export const sameNumbers = (a: string, b: string) => numsOf(a).sort().join() === numsOf(b).sort().join();

export function noteText(v: Visit): string {
  const S: [string, string][] = [["complaint", "C/O"], ["history", "H/O"], ["vital", "Vitals"], ["exam", "O/E"], ["diagnosis", "Dx"], ["test", "Tests"], ["advice", "Advice"], ["followup", "Review"]];
  const out = S.map(([s, l]) => [l, bySec(v, s).map(lineText).join("; ")]).filter(([, x]) => x).map(([l, x]) => `${l}: ${l === "Review" ? x.replace(/^review (in )?/i, "") : x}`);
  out.splice(2, 0, `Allergies: ${allergyText(v)}`);
  out.push("Rx:", ...v.meds.map((m, i) => { const d = drugTitle(m); return `${i + 1}. ${m.action === "stop" ? "STOP " : ""}${d.generic} ${d.strength}${d.brand ? ` (${d.brand})` : ""} ${m.action === "stop" ? "" : [qtyWords(m.qty), m.freq, m.timing, m.duration, m.note].filter(Boolean).join(", ")}`.replace(/\s+/g, " ").trim(); }));
  return out.join("\n");
}
export function shareText(v: Visit, h: Letterhead, lang: Lang, advice: string[]): string {
  const p = v.patient;
  return [h.name && `${h.name}${h.clinic ? `, ${h.clinic}` : ""}`, `${p.name}, ${p.age} ${p.sex}  ${new Date(v.approvedAt || v.at).toLocaleDateString("en-IN")}`, "", ...v.meds.map((m, i) => { const d = drugTitle(m); return `${i + 1}. ${d.brand || d.generic} ${d.strength}\n   ${instruction(m, lang)}`; }), "", ...advice].join("\n").trim();
}
