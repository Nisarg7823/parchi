import { describe, expect, it } from "vitest";
import { doseMg, runChecks } from "../lib/checks";
import { drugsInText, resolveDrug, suggestDrug } from "../lib/formulary";
import { SAMPLES, SAMPLE_LAST } from "../lib/samples";
import { drugTitle, instruction, LANGS, lineText, sameNumbers, whenWords, type Lang } from "../lib/slip";
import { learn, mergeDraft, readMissed } from "../lib/store";
import { freqAgrees, freqCues, hasNegator, locate, numbersIn } from "../lib/text";
import { quietCut, splitAll, wav } from "../lib/recorder";
import { blankMed, blankVisit, type Line, type Med, type Visit } from "../lib/types";

const med = (o: Partial<Med>): Med => ({ ...blankMed(), source: "heard", quote: "", ...o });
const line = (section: Line["section"], text: string, quote = text, status: Line["status"] = "present"): Line => ({ id: section + text, section, text, quote, status, source: "heard" });
const visit = (transcript: string, meds: Partial<Med>[], lines: Line[] = [], p: Partial<Visit["patient"]> = {}): Visit => ({ ...blankVisit(), transcript, patient: { ...blankVisit().patient, name: "A", age: "40", sex: "M", ...p }, lines, meds: meds.map(med) });
const ids = (v: Visit, last?: Visit) => runChecks(v, last).filter((f) => f.level === "stop").map((f) => f.id.split(":").slice(1).join(":"));

describe("numbers as spoken", () => {
  it.each([["six fifty", 650], ["dolo six hundred fifty", 650], ["chhe sau pachas", 650], ["one twenty five", 125], ["paanch din", 5], ["५ दिन", 5], ["પાંચ દિવસ", 5], ["૫ દિવસ", 5], ["one point five", 1.5], ["dedh goli", 1.5], ["sadhe saat", 7.5], ["one thousand", 1000], ["ek hazaar", 1000], ["five hundred", 500], ["twenty five", 25], ["৫ দিন", 5], ["one hundred one point four", 101], ["98.6", 98.6]])("%s", (s, n) => expect(numbersIn(s).has(n as number)).toBe(true));
  it("does not invent", () => { expect(numbersIn("Dolo 500").has(650)).toBe(false); expect(numbersIn("fifteen").has(50)).toBe(false); });
});
describe("quotes", () => {
  const t = "Teen din se bukhar hai. Khansi? Nahi khansi nahi hai. Dolo 650 din mein teen baar.";
  it("finds exact words and highlights them", () => { const a = locate("Dolo 650, din mein", t)!; expect(t.slice(a.start, a.end)).toBe("Dolo 650 din mein"); });
  it("tolerates a small slip", () => expect(locate("nahi khansi hai", t)).not.toBeNull());
  it("rejects invention", () => expect(locate("chest pain since morning", t)).toBeNull());
  it("rejects a short invention", () => expect(locate("chest pain", t)).toBeNull());
  it("negators", () => { expect(hasNegator("Nahi khansi nahi hai")).toBe(true); expect(hasNegator("ના, ડાયાબિટીસ નથી")).toBe(true); expect(hasNegator("bukhar aa raha hai")).toBe(false); });
});
describe("frequency", () => {
  it("reads speech", () => {
    expect(freqAgrees("TDS", freqCues("din mein teen baar"))).toBe(true);
    expect(freqAgrees("BD", freqCues("din mein teen baar"))).toBe(false);
    expect(freqAgrees("1-0-1", freqCues("subah shaam khaane ke baad"))).toBe(true);
    expect(freqAgrees("OD", freqCues("once a week"))).toBe(false);
    expect(freqAgrees("0-0-1", freqCues("raat ko ek"))).toBe(true);
    expect(freqAgrees("BD", freqCues("Dolo 650"))).toBeNull();
    expect(freqAgrees("1-0-1", freqCues("સવારે અને રાત્રે જમ્યા પછી"))).toBe(true);
  });
});
describe("medicine list", () => {
  it("resolves brands and never strips a meaningful suffix", () => {
    expect(resolveDrug("Dolo 650")!.generic.id).toBe("paracetamol");
    expect(resolveDrug("Pan-D")!.generic.id).toBe("pantoprazole + domperidone");
    expect(resolveDrug("Pan 40")!.generic.id).toBe("pantoprazole");
    expect(resolveDrug("Telma-H")!.generic.id).toContain("hydrochlorothiazide");
    expect(resolveDrug("Zerodol-SP")!.generic.id).toContain("serratio");
    expect(resolveDrug("Amoxicillin and clavulanic acid")!.generic.id).toBe("amoxicillin + clavulanic acid");
    expect(resolveDrug("Telma XYZ")).toBeUndefined();
  });
  it("suggests, not substitutes", () => { expect(resolveDrug("Azithrol")).toBeUndefined(); expect(suggestDrug("Azithrol")).toContain("azithral"); });
  it("scans text", () => expect(drugsInText("telma h aur dolo do, company nahi").map((d) => d.hit.name)).toEqual(["telma h", "dolo"]));
});
describe("must never get past the doctor", () => {
  it("invented medicine", () => expect(ids(visit("bukhar hai", [{ heard: "Azithral", brand: "Azithral", strength: "500 mg", freq: "OD", quote: "Azithral 500 once a day" }]))).toContain("src:Azithral"));
  it("invented strength", () => expect(ids(visit("Dolo teen baar", [{ heard: "Dolo", brand: "Dolo", strength: "650 mg", freq: "TDS", quote: "Dolo teen baar" }]))).toContain("num-strength:650 mg"));
  it("missing strength and frequency", () => { const x = ids(visit("Dolo de do", [{ heard: "Dolo", brand: "Dolo", quote: "Dolo de do" }])); expect(x).toContain("no-strength"); expect(x).toContain("no-freq"); });
  it("fixed combinations don't nag", () => expect(ids(visit("Combiflam BD 3 days", [{ heard: "Combiflam", brand: "Combiflam", freq: "BD", duration: "3 days", quote: "Combiflam BD 3 days" }]))).toEqual([]));
  it("wrong frequency", () => expect(ids(visit("Dolo 650 teen baar", [{ heard: "Dolo", brand: "Dolo", strength: "650 mg", freq: "BD", quote: "Dolo 650 teen baar" }]))).toContain("freq:BD"));
  it("strength that isn't sold", () => expect(ids(visit("Telma 14 once", [{ heard: "Telma", brand: "Telma", strength: "14 mg", freq: "OD", quote: "Telma 14 once" }]))).toContain("odd:14 mg"));
  it("penicillin allergy", () => expect(ids(visit("penicillin se rash hua tha. Augmentin 625 BD 5 days", [{ heard: "Augmentin", brand: "Augmentin", strength: "625 mg", freq: "BD", duration: "5 days", quote: "Augmentin 625 BD 5 days" }], [line("allergy", "Penicillin: rash", "penicillin se rash hua tha")]))).toContain("allergy:penicillin"));
  it("no allergy is not an allergy", () => expect(ids(visit("penicillin allergy nahi. Mox 500 TDS", [{ heard: "Mox", brand: "Mox", strength: "500 mg", freq: "TDS", quote: "Mox 500 TDS" }], [line("allergy", "Penicillin allergy", "penicillin allergy nahi", "denied")]))).toEqual([]));
  it("allergy talked about and lost", () => expect(ids(visit("sulfa se allergy hai", []))).toContain("allergy-lost"));
  it("same ingredient twice", () => expect(ids(visit("Dolo 650 TDS Combiflam BD", [{ heard: "Dolo", brand: "Dolo", strength: "650 mg", freq: "TDS", quote: "Dolo 650 TDS" }, { heard: "Combiflam", brand: "Combiflam", freq: "BD", quote: "Combiflam BD" }]))).toContain("dup:paracetamol"));
  it("daily methotrexate", () => expect(ids(visit("Folitrax 10 daily", [{ heard: "Folitrax", brand: "Folitrax", strength: "10 mg", freq: "OD", quote: "Folitrax 10 daily" }]))).toContain("mtx:OD"));
  it("nsaid with kidney disease", () => expect(ids(visit("kidney weak hai. Brufen 400 BD", [{ heard: "Brufen", brand: "Brufen", strength: "400 mg", freq: "BD", quote: "Brufen 400 BD" }], [line("history", "Kidney disease", "kidney weak hai")]))).toContain("ckd"));
  it("nitrate with sildenafil", () => expect(ids(visit("Sorbitrate 5 SOS Viagra 50 SOS", [{ heard: "Sorbitrate", brand: "Sorbitrate", strength: "5 mg", freq: "SOS", quote: "Sorbitrate 5 SOS" }, { heard: "Viagra", brand: "Viagra", strength: "50 mg", freq: "SOS", quote: "Viagra 50 SOS" }]))).toContain("nit-pde5"));
  it("child overdose by weight", () => {
    const o = { heard: "Calpol", brand: "Calpol", form: "syrup", strength: "250 mg/5 ml", freq: "SOS", quote: "Calpol 250 per 5 ml" };
    expect(doseMg(med({ ...o, qty: "4 ml" }))).toBe(200);
    expect(ids(visit("Calpol 250 per 5 ml 4 ml", [{ ...o, quote: "Calpol 250 per 5 ml 4 ml", qty: "4 ml" }], [], { age: "4", weight: "15 kg" }))).toEqual([]);
    expect(ids(visit("Calpol 250 per 5 ml 10 ml", [{ ...o, quote: "Calpol 250 per 5 ml 10 ml", qty: "10 ml" }], [], { age: "4", weight: "15 kg" })).some((x) => x.startsWith("kg:"))).toBe(true);
    expect(ids(visit("Calpol 250 per 5 ml", [{ ...o, qty: "5 ml" }], [], { age: "4" }))).toContain("weight");
  });
  it("impossible BP", () => expect(ids(visit("BP 1300 by 80", [], [line("vital", "BP 1300/80", "BP 1300 by 80")]))).toContain("range:BP 1300/80"));
  it("invented vital", () => expect(ids(visit("BP theek hai", [], [line("vital", "BP 120/80", "BP theek hai")]))).toContain("num:BP 120/80"));
  it("levothyroxine unit", () => expect(ids(visit("Thyronorm 50 OD", [{ heard: "Thyronorm", brand: "Thyronorm", strength: "50 mg", freq: "OD", quote: "Thyronorm 50 OD" }]))).toContain("unit:50 mg"));
  it("levothyroxine right unit is quiet", () => expect(ids(visit("Thyronorm 50 OD", [{ heard: "Thyronorm", brand: "Thyronorm", strength: "50 mcg", freq: "OD", quote: "Thyronorm 50 OD" }]))).toEqual([]));
  it("relative's illness", () => expect(runChecks(visit("meri maa ko sugar thi", [], [line("history", "Diabetes", "meri maa ko sugar thi")])).some((f) => f.id.includes("kin:"))).toBe(true));
  it("negation flipped", () => expect(runChecks(visit("khansi nahi hai", [], [line("complaint", "Cough", "khansi nahi hai")])).some((f) => f.id.includes("neg:"))).toBe(true));
  it("month and week durations", () => { const f = runChecks(visit("Telma 40 once ek mahina", [{ heard: "Telma", brand: "Telma", strength: "40 mg", freq: "OD", duration: "30 days", quote: "Telma 40 once ek mahina" }])); expect(f.filter((x) => x.id.includes("num-"))).toEqual([]); });
  it("mentioned but not written", () => expect(runChecks(visit("Azithral bhi likh do", [])).some((f) => f.id === "note:unwritten:azithral")).toBe(true));
  it("topical NSAID isn't treated as a tablet", () => expect(ids(visit("kidney weak. Volini gel BD", [{ heard: "Volini gel", brand: "Volini", form: "gel", freq: "BD", quote: "Volini gel BD" }], [line("history", "Kidney disease", "kidney weak")]))).toEqual([]));
});
describe("repeat visit", () => {
  const last = SAMPLE_LAST(), T = SAMPLES[2].text;
  it("numbers from last visit are accepted, a changed one is checked", () => {
    const v = visit(T, [{ heard: "Glycomet", brand: "Glycomet", strength: "1000 mg", freq: "1-0-1", duration: "1 month", quote: "Glycomet 500 ki jagah 1000 kar do, subah shaam khaane ke baad" }, { heard: "Telma", brand: "Telma", strength: "40 mg", freq: "1-0-0", duration: "30 days", quote: "Same dawai continue karo", action: "continue" }]);
    expect(ids(v, last)).toEqual([]);
    v.meds[1].strength = "80 mg";
    expect(ids(v, last)).toContain("num-strength:80 mg");
  });
});
describe("merging drafts", () => {
  const raw = { lines: [{ section: "complaint", text: "Fever", quote: "bukhar", status: "present" }], meds: [{ heard: "Dolo", brand: "Dolo", generic: "paracetamol", strength: "650 mg", freq: "tds", quote: "Dolo 650 TDS", action: "start" }] };
  it("keeps edits, deletions and typed rows", () => {
    let v = mergeDraft({ ...blankVisit(), transcript: "bukhar Dolo 650 TDS" }, raw);
    expect(v.meds[0].freq).toBe("TDS");
    v = { ...v, meds: [{ ...v.meds[0], strength: "500 mg", edited: ["strength"] }], dropped: [v.lines[0].key!], lines: [] };
    v = mergeDraft(v, raw);
    expect(v.meds).toHaveLength(1); expect(v.meds[0].strength).toBe("500 mg"); expect(v.meds[0].conflict).toBeUndefined(); expect(v.lines).toHaveLength(0);
    v = mergeDraft(v, { meds: [{ ...raw.meds[0], strength: "1000 mg" }] });
    expect(v.meds[0].strength).toBe("500 mg"); expect(v.meds[0].conflict).toContain("1000 mg");
  });
  it("survives junk", () => expect(mergeDraft(blankVisit(), { lines: [{ section: "zzz", text: 4 }], meds: [{}] } as never).meds).toEqual([]));
  it("missed facts must be real", () => expect(readMissed({ facts: [{ fact: "Chest pain", quote: "seene mein dard hai", in_note: "absent", critical: true }] }, { ...blankVisit(), transcript: "sab theek" })).toEqual([]));
  it("never learns a child's dose", () => expect(learn({}, visit("", [{ brand: "Calpol", heard: "Calpol" }], [], { age: "4" }))).toEqual({}));
});
describe("patient slip", () => {
  const m = med({ brand: "Dolo", heard: "Dolo", strength: "650 mg", qty: "1 tablet", freq: "1-0-1", timing: "after food", duration: "5 days" });
  it("generic in capitals, brand beside it", () => expect(drugTitle(m)).toMatchObject({ generic: "PARACETAMOL", brand: "Dolo", strength: "650 mg" }));
  it("Hindi", () => expect(instruction(m, "hi")).toBe("1 गोली, सुबह, रात, खाने के बाद, 5 दिन"));
  it("every language covers every frequency", () => { for (const l of Object.keys(LANGS) as Lang[]) for (const f of ["OD", "BD", "TDS", "QID", "HS", "SOS", "STAT", "WEEKLY", "ALT", "Q6H", "1-0-0", "1-1-1-1"]) { const w = whenWords(f, l); expect(w && w !== f && !w.includes("undefined")).toBeTruthy(); } });
  it("uneven doses", () => expect(whenWords("2-0-1", "en")).toBe("morning 2, night 1"));
  it("negatives and doubts", () => { expect(lineText(line("complaint", "Cough", "", "denied"))).toBe("No cough"); expect(lineText(line("diagnosis", "Viral fever", "", "unsure"))).toBe("? Viral fever"); });
  it("translation can't change a number", () => { expect(sameNumbers("Come back in 5 days", "५ दिन बाद आएं")).toBe(true); expect(sameNumbers("Come back in 5 days", "7 दिन बाद आएं")).toBe(false); });
});
describe("audio", () => {
  it("splits long audio under 30 s at quiet points and drops silence", () => {
    const p = new Float32Array(16000 * 70).map((_, i) => (Math.floor(i / 16000) % 6 === 5 ? 0 : Math.sin(i / 5) * 0.2));
    const c = splitAll(p); expect(c.length).toBeGreaterThan(2); expect(Math.max(...c.map((x) => x.length))).toBeLessThanOrEqual(27 * 16000);
    expect(splitAll(new Float32Array(16000 * 10))).toEqual([]);
    expect(wav(new Float32Array(10)).byteLength).toBe(64); expect(quietCut(p, 0)).toBeGreaterThan(0);
  });
});
