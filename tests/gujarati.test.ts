import { describe, expect, it } from "vitest";
import { runChecks } from "../lib/checks";
import { drugsInText, resolveDrug } from "../lib/formulary";
import { SAMPLES } from "../lib/samples";
import { mergeDraft } from "../lib/store";
import { freqAgrees, freqCues, hasKin, numbersIn } from "../lib/text";
import { blankVisit } from "../lib/types";
import { needs } from "../lib/unsaid";

const T = "બોલો, શું તકલીફ છે? સાહેબ, કાલે રાત્રે લગ્નમાં જમ્યા પછી ઉલટી થાય છે. ચાર વાર ઉલટી થઈ અને પેટમાં દુખે છે. ઝાડા થયા? હા, ત્રણ વાર. મારી પત્નીને પણ ઉલટી થઈ છે. ઝાડામાં લોહી આવે છે? ના, લોહી નથી. કોઈ દવાની એલર્જી છે? ના. મને ડાયાબિટીસ છે, ગ્લાયકોમેટ પાંચસો ચાલુ છે. તાવ સો પોઈન્ટ ચાર છે. ફૂડ પોઈઝનિંગ છે. ઓન્ડેમ ચાર, સવારે અને સાંજે જમ્યા પહેલાં, ત્રણ દિવસ, ના, બે દિવસ. પેન્ટોસિડ સવારે ખાલી પેટે, પાંચ દિવસ. ઉલટી બંધ ન થાય તો તરત આવજો. બે દિવસ પછી બતાવજો.";

describe("medicine names in Indian scripts", () => {
  it.each([["ડોલો", "dolo"], ["ઓન્ડેમ", "ondem"], ["પેન્ટોસિડ", "pantocid"], ["ગ્લાયકોમેટ", "glycomet"], ["કોમ્બીફ્લામ", "combiflam"], ["ઓગમેન્ટિન", "augmentin"], ["એઝિથ્રોમાયસિન", "azithromycin"], ["બ્રુફેન", "brufen"], ["ટેલ્મા", "telma"], ["ક્રોસિન", "crocin"], ["સેટઝીન", "cetzine"], ["પેરાસિટામોલ", "paracetamol"], ["મેટફોર્મિન", "metformin"], ["डोलो", "dolo"], ["क्रोसिन", "crocin"], ["ऑगमेंटिन", "augmentin"], ["कॉम्बिफ्लेम", "combiflam"], ["ग्लाइकोमेट", "glycomet"], ["टेल्मा", "telma"], ["ब्रूफेन", "brufen"]])("%s is %s", (w, n) => expect(resolveDrug(w)?.name).toBe(n));
  it("ordinary words aren't medicines", () => {
    const plain = "હું પણ આવ્યો. પાન ખાધું. કાલે સવારે દુખાવો હતો. કેમ છો? બધું સારું છે. મને ચક્કર આવે છે. માથું દુખે છે. દવા લીધી હતી. પાણી વધારે પીજો. આરામ કરો. ડોક્ટર સાહેબ, મારા દીકરાને ઉધરસ છે. ગળામાં દુખે છે. ભૂખ નથી લાગતી. ઊંઘ નથી આવતી. सर दर्द है, पेट में दर्द है, बुखार है, आराम करो, पानी पियो, खाना खाया, कल आना, दवा ली थी, नींद नहीं आती, चक्कर आते हैं, सांस फूलती है. मला ताप आहे, डोकं दुखतं, औषध घेतलं.";
    expect(drugsInText(plain).map((d) => d.hit.name)).toEqual([]);
  });
  it("finds them all in a real visit", () => expect(drugsInText(T).map((d) => d.hit.name)).toEqual(["glycomet", "ondem", "pantocid"]));
});
describe("numbers and timing", () => {
  it.each([["છસો પચાસ", 650], ["પાંચસો", 500], ["સો પોઈન્ટ ચાર", 100.4], ["એકસો વીસ", 120], ["એકસો ચાલીસ", 140], ["નેવું", 90], ["ચાલીસ", 40], ["સાઠ", 60], ["अड़तीस", 38], ["एक सौ चालीस", 140], ["एक सौ एक पॉइंट चार", 101.4], ["સો એક", 101]])("%s", (s, n) => expect([...numbersIn(s)]).toContain(n));
  it("timing", () => {
    expect(freqAgrees("TDS", freqCues("દિવસમાં ત્રણ વખત"))).toBe(true); expect(freqAgrees("BD", freqCues("દિવસમાં ત્રણ વખત"))).toBe(false);
    expect(freqAgrees("1-0-1", freqCues("સવાર સાંજ"))).toBe(true); expect(hasKin("મારી પત્નીને પણ ઉલટી થઈ છે")).toBe(true);
  });
});
it("live list knows what was said in Gujarati", () => {
  expect(needs(T).filter((n) => !n.done).map((n) => n.label)).toEqual(["pantocid: strength"]);
  expect(needs("તાવ છે. ડોલો છસો પચાસ આપું છું").filter((n) => !n.done).map((n) => n.label)).toEqual(["Allergies", "dolo: how often", "Number of days", "When to come back"]);
});
it("a real Gujarati answer from the AI raises only the true gap", () => {
  const L = (section: string, text: string, quote: string, status = "present") => ({ section, text, quote, status });
  const v = mergeDraft({ ...blankVisit(), transcript: T, patient: { ...blankVisit().patient, name: "Jignesh", age: "35" } }, {
    lines: [L("complaint", "Diarrhea x 3 episodes", "ઝાડા થયા? હા, ત્રણ વાર"), L("history", "Wife also had vomiting", "મારી પત્નીને પણ ઉલટી થઈ છે"), L("complaint", "Blood in stools", "ઝાડામાં લોહી આવે છે? ના, લોહી નથી", "denied"), L("history", "Diabetes, on Glycomet 500", "મને ડાયાબિટીસ છે, ગ્લાયકોમેટ પાંચસો ચાલુ છે"), L("allergy", "No known drug allergy", "કોઈ દવાની એલર્જી છે? ના", "denied"), L("vital", "Temp 100.4 F", "તાવ સો પોઈન્ટ ચાર છે")],
    meds: [{ heard: "ઓન્ડેમ", brand: "Ondem", generic: "ondansetron", strength: "4 mg", qty: "", freq: "1-0-1", timing: "before food", duration: "2 days", quote: "ઓન્ડેમ ચાર, સવારે અને સાંજે જમ્યા પહેલાં, ત્રણ દિવસ, ના, બે દિવસ", action: "start" }, { heard: "પેન્ટોસિડ", brand: "Pantocid", generic: "pantoprazole", qty: "", freq: "1-0-0", timing: "empty stomach", duration: "5 days", quote: "પેન્ટોસિડ સવારે ખાલી પેટે, પાંચ દિવસ", action: "start" }],
  } as never);
  expect(runChecks(v).map((f) => f.msg)).toEqual(["Strength wasn't said."]);
});
it("an amount nobody spoke is kept and asked about, not hidden", () => {
  const q = "ઓન્ડેમ ચાર, સવારે અને સાંજે, બે દિવસ";
  const v = mergeDraft({ ...blankVisit(), transcript: q, patient: { ...blankVisit().patient, name: "A", age: "40" } }, { meds: [{ heard: "ઓન્ડેમ", brand: "Ondem", strength: "4 mg", qty: "1 tablet", freq: "1-0-1", duration: "2 days", quote: q, action: "start" }] } as never);
  expect(v.meds[0].qty).toBe("1 tablet");
  expect(runChecks(v).filter((f) => f.id.includes("num-qty")).map((f) => f.level)).toEqual(["check"]);
});
it("a wrong strength in Gujarati is still caught", () => {
  const v = mergeDraft({ ...blankVisit(), transcript: "ડોલો પાંચસો સવારે અને રાત્રે", patient: { ...blankVisit().patient, name: "A", age: "40" } }, { meds: [{ heard: "ડોલો", brand: "Dolo", strength: "650 mg", freq: "1-0-1", quote: "ડોલો પાંચસો સવારે અને રાત્રે", action: "start" }] } as never);
  expect(runChecks(v).some((f) => f.id.includes("num-strength"))).toBe(true);
});
it("the Gujarati sample has no phantom medicines", () => expect(drugsInText(SAMPLES[4].text).map((d) => d.hit.name)).toEqual(["zerodol p", "shelcal"]));
