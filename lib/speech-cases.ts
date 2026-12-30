// Short lines to read aloud, to measure how well speech is heard. Scored by plain code, so scoring costs nothing.
import { genericOf } from "./checks";
import { drugsInText, resolveDrug } from "./formulary";
import { blankMed } from "./types";
import { freqCues, numbersIn } from "./text";
import type { Spoken } from "./spoken";

/** when: cues from freqCues that must be heard. */
export type Want = { drug: string; strength?: number; days?: number; when: string[] };
export type Case = { id: string; lang: Spoken; say: string; want: Want[]; numbers?: number[] };
export const CASES: Case[] = [
  { id: "gu1", lang: "gu-IN", say: "ત્રણ દિવસથી તાવ આવે છે. ડોલો છસો પચાસ, દિવસમાં ત્રણ વાર, જમ્યા પછી, પાંચ દિવસ.", want: [{ drug: "dolo", strength: 650, days: 5, when: ["TDS"] }] },
  { id: "gu2", lang: "gu-IN", say: "ઝાડા અને ઉલટી થાય છે. ઓન્ડેમ ચાર, સવારે અને સાંજે, બે દિવસ. સાથે ઓઆરએસ પીતા રહેજો.", want: [{ drug: "ondem", strength: 4, days: 2, when: ["MORNING", "EVENING"] }] },
  { id: "gu3", lang: "gu-IN", say: "બીપી એકસો પચાસ બાય નેવું છે. ટેલ્મા ચાલીસ, સવારે એક, ત્રીસ દિવસ.", want: [{ drug: "telma", strength: 40, days: 30, when: ["MORNING"] }], numbers: [150, 90] },
  { id: "gu4", lang: "gu-IN", say: "એસિડિટી રહે છે. પેન્ટોસિડ ચાલીસ, સવારે ખાલી પેટે, દસ દિવસ. તીખું ખાવાનું બંધ.", want: [{ drug: "pantocid", strength: 40, days: 10, when: ["MORNING"] }] },
  { id: "hi1", lang: "hi-IN", say: "सूखी खांसी है पांच दिन से. मॉन्टेयर एलसी रात को एक गोली, सात दिन.", want: [{ drug: "montair lc", days: 7, when: ["NIGHT"] }] },
  { id: "hi2", lang: "hi-IN", say: "शुगर दो सौ दस आया है. ग्लाइकोमेट पांच सौ, सुबह शाम खाने के बाद, तीस दिन.", want: [{ drug: "glycomet", strength: 500, days: 30, when: ["MORNING", "EVENING"] }], numbers: [210] },
  { id: "hi3", lang: "hi-IN", say: "गले में दर्द और बुखार है. एज़िथ्राल पांच सौ, दिन में एक बार, तीन दिन.", want: [{ drug: "azithral", strength: 500, days: 3, when: ["OD"] }] },
  { id: "hi4", lang: "hi-IN", say: "पेट में मरोड़ है. मेफ्टाल स्पास, ज़रूरत पड़ने पर, दो दिन.", want: [{ drug: "meftal spas", days: 2, when: ["SOS"] }] },
  { id: "mix1", lang: "hi-IN", say: "Augmentin 625 subah shaam khaane ke baad paanch din, aur Pantop 40 subah khaali pet paanch din.", want: [{ drug: "augmentin", strength: 625, days: 5, when: ["MORNING", "EVENING"] }, { drug: "pantop", strength: 40, days: 5, when: ["MORNING"] }] },
  { id: "mix2", lang: "hi-IN", say: "BP 140 by 90 hai. Amlong 5 roz subah ek goli, ek mahina. Namak kam karo.", want: [{ drug: "amlong", strength: 5, when: ["OD", "MORNING"] }], numbers: [140, 90] },
  { id: "mix3", lang: "gu-IN", say: "Knee pain છે? Zerodol SP સવારે અને સાંજે જમ્યા પછી, પાંચ દિવસ. Shelcal 500 રોજ એક, ત્રીસ દિવસ.", want: [{ drug: "zerodol sp", days: 5, when: ["MORNING", "EVENING"] }, { drug: "shelcal", strength: 500, days: 30, when: ["OD"] }] },
  { id: "mix4", lang: "hi-IN", say: "Bachche ko Calpol syrup paanch nahi, chaar ml, din mein teen baar, teen din.", want: [{ drug: "calpol", days: 3, when: ["TDS"] }], numbers: [4] },
];

export type Score = { right: string[]; wrong: string[] };
/** The stretch of words that belongs to one medicine: from its name to the next medicine. */
export function score(text: string, c: Case): Score {
  const s: Score = { right: [], wrong: [] }, mark = (ok: boolean, what: string) => (ok ? s.right : s.wrong).push(what);
  const same = (name: string) => { const h = resolveDrug(name); return h ? genericOf({ ...blankMed(), brand: h.name, generic: h.generic.id }) : name; };
  const hits = drugsInText(text);
  for (const w of c.want) {
    const i = hits.findIndex((h) => h.hit.generic.id === same(w.drug));
    mark(i >= 0, `${w.drug}: name`);
    const part = i < 0 ? "" : text.slice(hits[i].index, hits[i + 1]?.index), n = numbersIn(part), cues = freqCues(part);
    if (w.strength) mark(n.has(w.strength), `${w.drug}: strength ${w.strength}`);
    if (w.days) mark(n.has(w.days), `${w.drug}: ${w.days} days`);
    for (const f of w.when) mark(cues.has(f), `${w.drug}: ${f.toLowerCase()}`);
  }
  const all = numbersIn(text); for (const n of c.numbers || []) mark(all.has(n), `number ${n}`);
  return s;
}
/** One line per language, then only what went wrong. */
export function summary(done: { id: string; text: string }[]): string {
  const rows = new Map<string, [number, number]>(), bad: string[] = [];
  for (const d of done) {
    const c = CASES.find((x) => x.id === d.id); if (!c) continue;
    const s = score(d.text, c), g = c.id.replace(/\d+$/, ""), r = rows.get(g) || [0, 0];
    rows.set(g, [r[0] + s.right.length, r[1] + s.right.length + s.wrong.length]);
    if (s.wrong.length) bad.push(`${c.id}: missed ${s.wrong.join(", ")}`);
  }
  const name: Record<string, string> = { gu: "Gujarati", hi: "Hindi", mix: "Mixed" };
  return [...[...rows].map(([g, [a, b]]) => `${name[g]}: ${a} of ${b} (${Math.round((a / b) * 100)}%)`), ...bad].join("\n");
}
