import { readFileSync } from "node:fs";
// The bigger medicine list: four levels of trust, what each one shows the doctor, and the script that builds the file.
import { afterEach, beforeAll, afterAll, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { runChecks } from "../lib/checks";
import { ALL_NAMES, drugsInText, ingredientChoices, listedCount, resolveDrug, searchDrug, setConfirmed, setListed } from "../lib/formulary";
import { buildMedicines, csvRows, ingredientOf, parseJanAushadhi, plainName } from "../lib/medicine-build";
import { SAMPLES } from "../lib/samples";
import { asPerson, closeDb } from "../lib/server/db";
import { blankMed, blankVisit, type Line, type Med } from "../lib/types";
import { localDb } from "./local-db.mjs";
import { mockAuth } from "./mock-auth.mjs";

const med = (name: string, o: Partial<Med> = {}): Med => ({ ...blankMed(), heard: name, brand: name, strength: "150 mg", freq: "BD", duration: "5 days", source: "typed", ...o });
const flagsFor = (m: Med, lines: Line[] = [], extra: Partial<ReturnType<typeof blankVisit>> = {}) => runChecks({ ...blankVisit(), patient: { ...blankVisit().patient, name: "A", age: "40" }, meds: [m], lines, ...extra });
const ids = (m: Med, lines: Line[] = []) => flagsFor(m, lines).filter((f) => f.target === m.id).map((f) => f.id.replace(m.id + ":", ""));
const allergy = (t: string): Line => ({ id: "al", section: "allergy", text: t, quote: "", status: "present", source: "typed" });
afterEach(() => { setListed({}); });

describe("the four levels", () => {
  it("reviewed: as now. No level, no extra check", () => {
    expect(resolveDrug("Dolo")!.level).toBeUndefined(); expect(ids(med("Dolo", { strength: "650 mg" })).filter((x) => /listed|norules/.test(x))).toEqual([]);
  });
  it("unknown: a stop, as now", () => {
    expect(resolveDrug("Zzzqqq")).toBeUndefined(); expect(ids(med("Zzzqqq"))).toContain("unknown:Zzzqqq");
  });
  it("listed: found, and a check says what it is and that nobody has reviewed it", () => {
    setListed({ ranzol: "ranitidine" });
    const h = resolveDrug("Ranzol 150")!; expect(h.level).toBe("listed"); expect(h.generic.id).toBe("ranitidine");
    const m = med("Ranzol"), f = flagsFor(m).find((x) => x.id === `${m.id}:listed:Ranzol`)!;
    expect(f).toMatchObject({ level: "check", msg: "I know this name, but nobody has reviewed it: Ranzol is ranitidine. Is that right?", confirm: { name: "Ranzol", generic: "ranitidine" } });
    expect(ids(m)).not.toContain("unknown:Ranzol"); expect(ids(m)).not.toContain("norules:Ranzol"); // ranitidine is reviewed, so its rules apply
  });
  it("listed with an ingredient nobody has reviewed: it says there are no dose or allergy rules, and never makes up a highest dose", () => {
    setListed({ zorbazole: "fooxamab + ranitidine" });
    const m = med("Zorbazole", { strength: "9999 mg", freq: "TDS" }), f = flagsFor(m).filter((x) => x.target === m.id);
    expect(f.find((x) => x.id.includes("norules"))).toMatchObject({ level: "check", msg: "I have no dose or allergy rules for this one." });
    expect(f.some((x) => /max:|odd:|daily:/.test(x.id))).toBe(false); // no limit exists, so none is applied
    expect(resolveDrug("zorbazole")!.generic).toMatchObject({ max: 0, strengths: [] });
  });
  it("listed: a strength still has to be said, once", () => { setListed({ ranzol: "ranitidine", fooxer: "fooxamab" }); for (const n of ["Ranzol", "Fooxer"]) expect(ids(med(n, { strength: "" })).filter((x) => x === "no-strength"), n).toHaveLength(1); });
  it("confirmed: no 'nobody reviewed it' check, and the ingredient's rules apply; found in text too", () => {
    setListed({ zenconf: "ranitidine" }); setConfirmed([{ name: "Zenconf", generic: "ranitidine" }]); // (kept for the rest of this file, so no other test uses this name)
    expect(resolveDrug("zenconf")!.level).toBe("confirmed"); expect(ids(med("Zenconf"))).not.toContain("listed:Zenconf");
    expect(drugsInText("Zenconf one tablet at night").map((d) => d.hit.name)).toEqual(["zenconf"]);
    expect(ALL_NAMES).toContain("zenconf");
  });
});

describe("text matching keeps to reviewed and confirmed names", () => {
  it("a listed name inside ordinary words is not turned into a medicine", () => {
    setListed({ ordinary: "ranitidine", every: "ranitidine", lasix: "furosemide", ranzol: "ranitidine" });
    expect(drugsInText("every ordinary day, take ranzol")).toEqual([]); // ranzol is only listed here
    expect(resolveDrug("every")).toBeDefined(); // but typing it as a medicine finds it, to be checked
  });
  it("the search box offers listed names after the reviewed ones, marked", () => {
    setListed({ ranzolid: "ranitidine" }); const r = searchDrug("ranzol"); expect(r.at(-1)).toMatchObject({ name: "ranzolid", level: "listed" });
    expect(ingredientChoices()).toContain("ranitidine");
  });
  it("the five samples find the same medicines with a very large list loaded", () => {
    const before = SAMPLES.map((s) => drugsInText(s.text).map((d) => d.hit.name));
    const big: Record<string, string> = {}; for (let i = 0; i < 60_000; i++) big[`brand${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + ((i / 26) | 0) % 26)}${String.fromCharCode(97 + ((i / 676) | 0) % 26)}`] = "paracetamol"; for (const w of ["fever", "tablet", "daily", "morning", "night", "pain", "cold", "mild", "after", "food", "water", "test", "review"]) big[w] = "paracetamol";
    setListed(big); expect(listedCount()).toBeGreaterThan(10_000);
    expect(SAMPLES.map((s) => drugsInText(s.text).map((d) => d.hit.name))).toEqual(before);
  });
});

describe("allergies through the new names", () => {
  it("a penicillin that isn't on the reviewed list still meets a penicillin allergy, by its ending", () => {
    setListed({ bazomox: "bazocillin" }); // -cillin: not a reviewed ingredient
    const m = med("Bazomox", { strength: "500 mg" }), f = flagsFor(m, [allergy("Penicillin")]).filter((x) => x.target === m.id);
    expect(f.find((x) => x.id.includes("allergy:penicillin"))).toMatchObject({ level: "stop" });
  });
  it("the same for cef- and -floxacin", () => {
    setListed({ cefzo: "cefzolinide", floxo: "bazofloxacin" });
    expect(flagsFor(med("Cefzo", { strength: "500 mg" }), [allergy("Cephalosporin")]).some((x) => x.id.includes("allergy:cephalosporin") && x.level === "stop")).toBe(true);
    expect(flagsFor(med("Floxo", { strength: "500 mg" }), [allergy("Ciprofloxacin")]).some((x) => x.id.includes("allergy") && x.level === "stop")).toBe(true);
  });
  it("a listed name made of reviewed ingredients carries their warning groups", () => {
    setListed({ amoxo: "amoxicillin" }); expect(flagsFor(med("Amoxo", { strength: "500 mg" }), [allergy("Penicillin")]).some((x) => x.id.includes("allergy:penicillin") && x.level === "stop")).toBe(true);
  });
});

describe("speed", () => {
  it("a slip of 10 medicines is checked in under 20 ms, with a big list loaded", () => {
    const big: Record<string, string> = {}; for (let i = 0; i < 60_000; i++) big[`zz${i.toString(36)}x`.replace(/[0-9]/g, (d) => "abcdefghij"[+d])] = "paracetamol"; big.ranzol = "ranitidine"; setListed(big);
    const meds = ["Dolo", "Ranzol", "Augmentin", "Pan", "Zzzqqq", "Telma", "Glycomet", "Ecosprin", "Montair", "Azithral"].map((n) => med(n));
    const v = { ...blankVisit(), patient: { ...blankVisit().patient, name: "A", age: "40" }, meds, transcript: "x" };
    runChecks(v); const t = performance.now(); for (let i = 0; i < 5; i++) runChecks(v); expect((performance.now() - t) / 5).toBeLessThan(20);
  });
});

describe("building the file", () => {
  const JA = `Sr No  Drug Code  Name of Medicine  Pack  MRP
1   101   Paracetamol Tablets IP 500 mg   10's   7.00
2   102   Ranitidine Tablets IP 150 mg   10's   9.00
3   103   Amoxycillin and Potassium Clavulanate
        Tablets IP 625 mg   10's   55.00
4   104   Protein Powder Vanilla 200 gm   1   250.00
5   105   Sanitary Napkin Pad   1   12.00
6   106   Cefzolinide Injection IP 1 g   1 vial   70.00
7   107   ??? 12 xx
8   108   Foobarol Tablets IP 10 mg   10's   5.00
Page 2 of 9`;
  const row = (name: string, disc: string, c1: string, c2 = "", type = "allopathy", full = c2 ? `${c1} + ${c2}` : "") => `"${name}",100,${disc},Maker,${type},strip of 10,"${c1}","${c2}","${full}"`;
  const CSV = ["name,price(₹),Is_discontinued,manufacturer_name,type,pack_size_label,short_composition1,short_composition2,salt_composition",
    row("Ranzol 150 Tablet", "FALSE", "Ranitidine (150mg)"), row("Ranzol 300 Tablet", "FALSE", "Ranitidine (300mg)"),
    row("Doubl Tablet", "FALSE", "Ranitidine (150mg)"), row("Doubl Plus Tablet", "FALSE", "Paracetamol (500mg)"),  // "plus" is cut from names, so these collide: two compositions
    row("Oldie Tablet", "TRUE", "Ranitidine (150mg)"),
    row("Amoxo Capsule", "FALSE", "Amoxycillin (500mg)"), row("Combo Tablet", "FALSE", "Paracetamol (500mg)", "Ranitidine (150mg)"),
    row("Mystery Tablet", "FALSE", "Unknownium (5mg)"), row("Half Tablet", "FALSE", "Ranitidine (150mg)", "Unknownium (5mg)"),
    row("Herbo Syrup", "FALSE", "Tulsi (5ml)", "", "ayurveda"), row("Dolo 650 Tablet", "FALSE", "Paracetamol (650mg)"),
    row("Foo Tablet", "FALSE", "Foobarol (10mg)"), row("X1 Tablet", "FALSE", "Ranitidine (150mg)")].join("\n");
  it("reads Jan Aushadhi rows, including a wrapped one, and counts what it drops", () => {
    const r = parseJanAushadhi(JA);
    expect(r.rows).toBe(8); expect(r.products.map((p) => p.ingredient)).toEqual(["paracetamol", "ranitidine", "amoxycillin + potassium clavulanate", "cefzolinide", "foobarol"]);
    expect(r.dropped).toEqual({ "not a medicine": 2, "can't read the name": 1 });
  });
  it("ingredients from a product name", () => { expect(ingredientOf("Metformin Hydrochloride Tablets IP 500 mg")).toBe("metformin hydrochloride"); expect(ingredientOf("Eye Drops 5 ml")).toBeNull(); expect(ingredientOf("Tablets IP")).toBeNull(); });
  it("keeps a brand only if it is sold, every ingredient is on the list, and every product with that name agrees", () => {
    const { file, report } = buildMedicines(JA, CSV), names = Object.keys(file.brands), comp = (n: string) => file.comps[file.brands[n]];
    expect(comp("ranzol")).toBe("ranitidine"); expect(comp("amoxo")).toBe("amoxicillin"); expect(comp("combo")).toBe("paracetamol + ranitidine"); expect(comp("foo")).toBe("foobarol"); // foobarol: only Jan Aushadhi has it
    for (const gone of ["doubl", "oldie", "mystery", "half", "herbo", "dolo"]) expect(names, gone).not.toContain(gone);
    expect(file.ingredients).toContain("foobarol"); expect(file.ingredients).not.toContain("paracetamol"); // reviewed ones are not repeated
    expect(report.brands.dropped).toMatchObject({ "no longer sold": 1, "not allopathy": 1 });
    expect(report.brands.dropped["brand left out: one brand name with two compositions"]).toBe(1);
    expect(report.brands.dropped["brand left out: an ingredient isn't on our list"]).toBe(2);
    expect(report.brands.dropped["brand left out: already on the reviewed list"]).toBe(1);
    expect(report.janAushadhi.dropped).toEqual({ "not a medicine": 2, "can't read the name": 1 });
    expect(names).toEqual([...names].sort()); // the same input always gives the same file
  });
  it("the built file loads, and a name in it behaves as 'listed'", () => {
    const { file } = buildMedicines(JA, CSV), brands: Record<string, string> = {}; for (const [n, i] of Object.entries(file.brands)) brands[n] = file.comps[i];
    setListed(brands, file.ingredients); expect(resolveDrug("Ranzol")!.level).toBe("listed"); expect(resolveDrug("Combo")!.generic.id).toBe("paracetamol + ranitidine"); expect(ingredientChoices()).toContain("foobarol");
  });
  it("never shows a brand with an ingredient missing: two ingredients count only when the full list confirms them", () => {
    const csv = [CSV, row("Trioz Syrup", "FALSE", "Paracetamol (5mg)", "Ranitidine (1mg)", "allopathy", "Paracetamol (5mg) + Ranitidine (1mg) + Foobarol (2mg)"), row("Hidden Tablet", "FALSE", "Paracetamol (5mg)", "Ranitidine (1mg)", "allopathy", ""), row("Hidden 5 Tablet", "FALSE", "Paracetamol (5mg)")].join("\n");
    const { file, report } = buildMedicines(JA, csv);
    expect(file.comps[file.brands.trioz]).toBe("foobarol + paracetamol + ranitidine"); expect(file.brands.hidden).toBeUndefined();
    expect(report.brands.dropped["brand left out: may have more ingredients than the file shows"]).toBe(1);
  });
  it("a salt's name keeps the ingredient's rules", () => {
    expect(["Diclofenac Sodium (50mg)", "Amoxycillin Trihydrate", "Metoprolol Succinate", "Cefuroxime Axetil", "Divalproex Sodium", "Thyroxine Sodium"].map(plainName)).toEqual(["diclofenac", "amoxicillin", "metoprolol", "cefuroxime", "valproate", "levothyroxine"]);
    expect(["Sodium Chloride", "Potassium Magnesium Citrate", "Azelastine Hydrochloride"].map(plainName)).toEqual(["sodium chloride", "potassium magnesium citrate", "azelastine"]);
  });
  it("the built list keeps warning groups under other names", () => {
    const { file } = buildMedicines(JA + "\n9 109 Co-Trimoxazole Tablets IP", CSV + "\n" + row("Zztrim Tablet", "FALSE", "Co-Trimoxazole"));
    setListed({ zztrim: file.comps[file.brands.zztrim], zzpen: "penicillin g", zzmet: "s-metoprolol" });
    expect(resolveDrug("zztrim")!.generic.tags).toContain("sulfa"); expect(resolveDrug("zzpen")!.generic.tags).toContain("penicillin"); expect(resolveDrug("zzmet")!.generic.tags).toContain("betablocker");
  });
  it("the committed list: no unknown references, nothing reviewed is overridden, and no known three-ingredient brand is cut to two", () => {
    const f = JSON.parse(readFileSync("public/medicines.json", "utf8")) as { ingredients: string[]; comps: string[]; brands: Record<string, number> };
    expect(Object.keys(f.brands).length).toBeGreaterThan(50_000); expect(Object.values(f.brands).every((i) => !!f.comps[i])).toBe(true);
    for (const n of ["dolo", "augmentin", "rantac", "glycomet trio", "ascoril"]) expect(f.brands[n], n).toBeUndefined();
  });
  it("reads the ways Jan Aushadhi writes combinations", () => {
    expect(ingredientOf("Chlorzoxazone 500mg, Diclofenac 50mg and Paracetamol 325mg Tablets")).toBe("chlorzoxazone + diclofenac + paracetamol");
    expect(ingredientOf("Risperidone 2mg Trihexyphenidyl 2 mg Tablets (mouth Dissolving )")).toBe("risperidone + trihexyphenidyl");
    expect(ingredientOf("Metformin 500mg (Prolonged release) and Glimepiride 0.5mg Tablets IP")).toBe("metformin + glimepiride");
    expect(ingredientOf("Betamethasone Valerate 0.1%w/w and Neomycin Sulfate 0.5%w/w Cream")).toBe("betamethasone valerate + neomycin sulfate");
  });
  it("refuses a brand list without the columns it needs", () => { expect(() => buildMedicines(JA, "a,b\n1,2")).toThrow(/needs the columns/); });
  it("reads quoted commas and quotes", () => { expect(csvRows('a,"b, c","d ""e"""\n1,2,3\n')).toEqual([["a", "b, c", 'd "e"'], ["1", "2", "3"]]); });
});

describe("saving a confirmed name for the clinic", () => {
  const modules = import.meta.glob("../app/api/medicines/route.ts");
  type H = Record<string, (r: Request) => Promise<Response>>;
  let auth: Awaited<ReturnType<typeof mockAuth>>, db: { exec: (s: string) => Promise<unknown>; query: <T>(s: string) => Promise<{ rows: T[] }> }, stop: () => Promise<void>;
  const A = "a0000000-0000-4000-8000-000000000001", B = "b0000000-0000-4000-8000-000000000001", ck: Record<string, string> = {}, uid: Record<string, string> = {};
  const call = async (method: string, cookie: string, body?: unknown) => ((await modules["../app/api/medicines/route.ts"]()) as H)[method](new Request("http://localhost/api/medicines", { method, headers: { host: "localhost", cookie, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }));
  beforeAll(async () => {
    auth = await mockAuth(0, async (i) => { await db.exec(`insert into auth.users values ('${i}') on conflict do nothing`); });
    const s = await localDb(5490, `insert into public.clinics (id, name) values ('${A}', 'A'), ('${B}', 'B');`); db = s.db as never; stop = s.stop;
    Object.assign(process.env, { PARCHI_MODE: "clinic", SUPABASE_URL: auth.url, SUPABASE_PUBLISHABLE_KEY: "pub", SUPABASE_SECRET_KEY: "secret", DATABASE_URL: "postgres://postgres@127.0.0.1:5490/postgres" });
    const signIn = (await import.meta.glob("../app/api/auth/sign-in/route.ts")["../app/api/auth/sign-in/route.ts"]()) as H;
    for (const [k, role, c] of [["d1", "doctor", A], ["d2", "doctor", A], ["a1", "assistant", A], ["far", "doctor", B]]) {
      const id = auth.add(`${k}@c.test`, "pw pw pw pw pw"); uid[k] = id; await db.exec(`insert into auth.users values ('${id}') on conflict do nothing; insert into public.staff (user_id, clinic_id, role, name) values ('${id}', '${c}', '${role}', '${k}');`);
      ck[k] = (await signIn.POST(new Request("http://localhost/api/auth/sign-in", { method: "POST", headers: { host: "localhost", "content-type": "application/json" }, body: JSON.stringify({ email: `${k}@c.test`, password: "pw pw pw pw pw" }) }))).headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    }
  });
  afterAll(async () => { await closeDb(); await stop(); await auth.stop(); });
  it("one doctor confirms, another in the same clinic sees it, another clinic doesn't", async () => {
    expect((await call("POST", ck.d1, { name: "Ranzol 150 Tablet", generic: "Ranitidine" })).status).toBe(200);
    expect(await (await call("GET", ck.d2)).json()).toEqual({ items: [{ name: "ranzol", generic: "ranitidine" }] });
    expect(await (await call("GET", ck.far)).json()).toEqual({ items: [] });
    expect((await call("POST", ck.d2, { name: "ranzol", generic: "ranitidine" })).status).toBe(200); // saying it twice is fine
    expect((await db.query("select 1 from public.clinic_medicines")).rows).toHaveLength(1);
  });
  it("refuses an ingredient nobody has heard of, a bad name, and an assistant", async () => {
    for (const b of [{ name: "Foo", generic: "notathing" }, { name: "Foo", generic: "ranitidine + notathing" }, { name: "", generic: "ranitidine" }, { name: "x; drop table", generic: "ranitidine" }, { name: "Foo" }]) expect((await call("POST", ck.d1, b)).status, JSON.stringify(b)).toBe(400);
    expect((await call("POST", ck.a1, { name: "Foo", generic: "ranitidine" })).status).toBe(403); expect((await call("GET", ck.a1)).status).toBe(403);
  });
  it("accepts a combination of reviewed ingredients", async () => { expect((await call("POST", ck.d1, { name: "Combo", generic: "paracetamol + ranitidine" })).status).toBe(200); void asPerson; });
});
