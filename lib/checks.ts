import { bpOdd, LABEL, pulseOdd, readingOf, spo2Odd, tempOdd } from "./readings";
import { drugsInText, endingTags, GENERICS, ingredients, isReviewed, resolveDrug, suggestDrug } from "./formulary";
import { phoneOk } from "./fields";
import { days, freqAgrees, freqCues, hasAllergyTalk, hasKin, hasNegator, locate, numbersIn, numsOf, timesPerDay } from "./text";
import type { Med, Visit } from "./types";

export type Flag = {
  id: string; // stable, so a confirmation survives a new draft but not a changed value
  target: string; // row id, "patient" or "note"
  level: "stop" | "check"; // stop: must be fixed or confirmed before approval
  msg: string;
  fix?: { label: string; name: string };
  pick?: { name: string }; // an unknown name: the doctor may say which ingredient it is, which saves it for this clinic
  confirm?: { name: string; generic: string }; // acknowledging this flag also saves the name as confirmed for this clinic
  field?: string;
};

export const isTopical = (m: Med) => /gel|cream|ointment|drop|spray|lotion|inhal|puff|rotacap|respule|nebul|patch|shampoo|mouthwash/i.test(`${m.form} ${m.heard} ${m.brand} ${m.qty}`) || /volini/i.test(m.heard);
export const genericOf = (m: Med) => {
  const h = resolveDrug(m.brand) || resolveDrug(m.heard) || resolveDrug(m.generic);
  return h ? h.generic.id : m.generic.toLowerCase();
};
export const tagsOf = (m: Med) => {
  const g = genericOf(m), h = resolveDrug(m.brand) || resolveDrug(m.heard) || resolveDrug(m.generic), t = new Set<string>(GENERICS.get(g)?.tags || h?.generic.tags || []);
  ingredients(g).forEach((i) => { GENERICS.get(i)?.tags.forEach((x) => t.add(x)); endingTags(i).forEach((x) => t.add(x)); }); // a name's ending can add a warning group, never remove one
  return t;
};
/** "18 months" is 1.5 years. */
export const ageYears = (a: string) => { const n = numsOf(a)[0]; return n === undefined ? null : /month|mahin|\bmo?\b/i.test(a) ? n / 12 : /week|day/i.test(a) ? n / 52 : n; };

/** mg in one dose, when it can be worked out. */
export function doseMg(m: Med): number | null {
  const g = GENERICS.get(genericOf(m));
  if (!g || g.id.includes("+") || !m.strength) return null;
  const s = m.strength.toLowerCase().replace(/,/g, "");
  if (/%|iu|unit/.test(s)) return null;
  let v = numsOf(s)[0];
  if (v === undefined) return null;
  if (/mcg|µg/.test(s) && g.unit === "mg") v /= 1000;
  else if (/\d\s*(g|gm|gram)\b/.test(s)) v *= 1000;
  if (/mg/.test(s) && g.unit === "mcg") v *= 1000;
  const per = s.match(/(?:\/|per)\s*(\d+(?:\.\d+)?)?\s*ml/);
  const q = m.qty.toLowerCase().replace("half", "0.5").replace("½", "0.5");
  const qn = numsOf(q)[0];
  if (per) return /ml/.test(q) && qn ? (v / Number(per[1] || 1)) * qn : null;
  if (/syrup|susp|drop|inj/i.test(m.form)) return null;
  return v * (qn && !/mg|ml|puff/.test(q) ? qn : 1);
}

const REFUSED = /\b(band kar|bandh kar|zaroorat nahi|zarurat nahi|jarurat nahi|nahi dena|nahi doonga|nahi dunga|nahi likh|mat lena|mat lo|mat do|not needed|no need|don't take|stop taking|stop it)|बंद कर|ज़रूरत नहीं|जरूरत नहीं|मत लेना|બંધ કર|જરૂર નથી|ન લેતા|ના લેતા|નહીં લેવાની|નહી લેવાની|લેવાની નથી/i;
const REACTED = /\b(rash|reaction|sooj|suj gaya|swell|swollen|suit nahi|chakatte|anaphyla|hives|behosh)|सूज|चकत्ते|रिएक्शन|સોજ/i;
const PAST = /\b(tha|thi|the|gaya|gayi|had|got|last time|pichli|pehle|hua|hui)\b|था|थी|गया|हुआ|હતું|થયું/i;
const ALLERGY: [string, RegExp][] = [
  ["penicillin", /penicil+in|amox|ampicil|augmentin|पेनिसिलिन|પેનિસિલિન/i],
  ["sulfa", /sulf|sulph|septran|bactrim|co-?trimox|सल्फा|સલ્ફા/i],
  ["nsaid", /nsaid|pain ?killer|brufen|ibuprofen|diclo|aspirin|combiflam|nimesulide|voveran|aceclo|दर्द की (दवा|गोली)/i],
  ["cephalosporin", /cef|ceph|taxim|zifi/i],
  ["quinolone", /floxacin|cipro|ciplox|quinolone/i],
];

export function runChecks(v: Visit, last?: Visit): Flag[] {
  const out: Flag[] = [];
  const T = v.transcript;
  const said = numbersIn(T);
  const lastNums = new Set<number>(last ? last.meds.flatMap((m) => [m.strength, m.duration, m.qty].flatMap(numsOf)) : []);
  const push = (target: string, level: Flag["level"], id: string, msg: string, x: Partial<Flag> = {}) => out.push({ target, level, id: `${target}:${id}`, msg, ...x });

  const p = v.patient;
  if (!p.name.trim()) push("patient", "stop", "name", "Add the patient's name.");
  if (p.phone && !phoneOk(p.phone)) push("patient", "stop", "phone", "The phone number isn't complete. Finish it or clear it.");
  const age = ageYears(p.age);
  if (age === null) push("patient", "stop", "age", "Add the patient's age. Dose checks need it.");

  const present = (s: string) => v.lines.filter((l) => l.section === s && l.status !== "denied");
  const allergies = present("allergy");
  const allText = allergies.map((l) => `${l.text} ${l.quote}`).join(" ; ");
  const conditions = v.lines.filter((l) => (l.section === "history" || l.section === "diagnosis" || l.section === "complaint") && l.status === "present").map((l) => l.text).join(" ; ").toLowerCase();
  const pregnant = p.pregnant || /(^|[^a-z])(pregnan(t|cy)|gravid|anc\b)/.test(conditions.replace(/pregnancy (loss|test negative)/g, ""));

  // ---- lines ----
  for (const l of v.lines) {
    if (l.source !== "heard" || l.edited) continue;
    const at = locate(l.quote, T);
    if (!at) { push(l.id, "stop", "src:" + l.text, "I can't find this in the conversation. Keep it only if it's right."); continue; }
    const neg = hasNegator(l.quote);
    const textNeg = /\b(no|not|unable|cannot|can't|loss|poor|reduced|less|absent|denies|without|non|in(ability|somnia)|missed|stopped|avoid|don't|never|irregular|low)\b/i.test(l.text);
    if (l.status === "present" && neg && !textNeg && ["complaint", "history", "allergy", "exam"].includes(l.section))
      push(l.id, l.section === "allergy" ? "stop" : "check", "neg:" + l.text, `The words include a "no": is this really present?`);
    if (l.status === "denied" && !neg) push(l.id, "check", "pos:" + l.text, "Written as absent, but the quoted words don't say no.");
    if (l.section === "history" && l.status === "present" && hasKin(l.quote) && !hasKin(l.text)) push(l.id, "check", "kin:" + l.text, "Is this the patient or a relative?");
    if (["vital", "exam", "complaint", "followup"].includes(l.section)) {
      const miss = numsOf(l.text).filter((n) => !said.has(n) && !(n % 7 === 0 && said.has(n / 7)) && !(n % 30 === 0 && said.has(n / 30)));
      if (miss.length) push(l.id, l.section === "vital" ? "stop" : "check", `num:${l.text}`, `I didn't hear ${miss.join(", ")} in the conversation.`);
    }
  }
  for (const l of v.lines.filter((x) => x.section === "vital")) {
    const bp = l.text.match(/(\d{2,4})\s*\/\s*(\d{2,3})/), n = numsOf(l.text)[0];
    const odd =
      (bp && bpOdd(Number(bp[1]), Number(bp[2]))) ||
      (/temp|fever/i.test(l.text) && n !== undefined && tempOdd(n)) ||
      (/spo|sat|oxygen/i.test(l.text) && numsOf(l.text.replace(/spo2/i, "")).some(spo2Odd)) ||
      (/pulse|heart rate|\bhr\b/i.test(l.text) && n !== undefined && pulseOdd(n));
    if (odd) push(l.id, "stop", "range:" + l.text, "This reading looks wrong. Check it.");
  }
  // A reading from the front desk next to a different one said in the room: keep both, and ask. Never pick one quietly.
  for (const d of v.lines.filter((x) => x.source === "desk" && x.section === "vital" && x.status !== "denied")) {
    const a = readingOf(d.text); if (!a) continue;
    const other = v.lines.find((x) => x.id !== d.id && x.source !== "desk" && x.section === "vital" && x.status !== "denied" && readingOf(x.text)?.kind === a.kind && readingOf(x.text)!.value !== a.value);
    if (other) push(d.id, "check", `desk:${a.value}:${readingOf(other.text)!.value}`, `${LABEL[a.kind]} was ${a.value} at the desk and ${readingOf(other.text)!.value} in the room. Keep the right one.`);
  }
  if (T && hasAllergyTalk(T) && !v.lines.some((l) => l.section === "allergy"))
    push("note", "stop", "allergy-lost", "An allergy was talked about, but nothing is written under allergies.");

  if (T && !v.lines.some((l) => l.section === "allergy" && l.status !== "denied"))
    for (const s of T.split(/[.?!।\n]+/)) {
      const d = drugsInText(s)[0] || (/penicil/i.test(s) ? { hit: { name: "penicillin" } } : null);
      if (d && REACTED.test(s) && PAST.test(s)) { push("note", "stop", "allergy-reacted:" + d.hit.name, `A past reaction to ${d.hit.name} may have been described: "${s.trim().slice(0, 90)}". Add it under allergies if so.`); break; }
    }

  // ---- medicines ----
  const active = v.meds.filter((m) => m.action !== "stop");
  const seen = new Map<string, Med>();
  for (const m of v.meds) {
    const g = genericOf(m), G = GENERICS.get(g), hit = resolveDrug(m.brand) || resolveDrug(m.heard) || resolveDrug(m.generic);
    const label = m.brand || m.heard || g;
    const heard = m.source === "heard";
    const ed = (f: string) => (m.edited as string[]).includes(f);

    if (heard && !m.nameEdited && !locate(m.quote, T)) push(m.id, "stop", "src:" + label, "I can't find this medicine in the conversation. Remove it unless you meant it.");
    if (!hit) {
      const s = suggestDrug(m.brand || m.heard || m.generic);
      push(m.id, "stop", "unknown:" + label, s.length ? `"${label}" isn't in my medicine list. Did you mean ${s[0]}?` : `"${label}" isn't in my medicine list, so I can't check it. Confirm the spelling.`, { pick: { name: label }, ...(s.length ? { fix: { label: `Use ${s[0]}`, name: s[0] } } : {}) });
    } else if (hit.level === "listed" || hit.level === "confirmed") {
      // A name from outside the reviewed list. Its ingredients' warning groups apply (see tagsOf); a stop for a missing strength is kept, because there is no list of its strengths to fall back on.
      if (hit.level === "listed") push(m.id, "check", "listed:" + label, `I know this name, but nobody has reviewed it: ${label} is ${hit.generic.id}. Is that right?`, { confirm: { name: label, generic: hit.generic.id } });
      if (ingredients(hit.generic.id).some((i) => !isReviewed(i))) push(m.id, "check", "norules:" + label, "I have no dose or allergy rules for this one.");
      if (!m.strength && !isTopical(m) && !(G && G.strengths.length > 1)) push(m.id, "stop", "no-strength", "Strength wasn't said.", { field: "strength" }); // (the rule below already covers an ingredient with known strengths)
    } else if (heard && !m.nameEdited && m.generic && m.brand) {
      const claimed = resolveDrug(m.generic);
      if (claimed && claimed.generic.id !== g) push(m.id, "check", "map:" + label, `${label} is ${g} in my list.`);
    }
    if (heard && !m.nameEdited && m.quote) {
      const named = drugsInText(m.quote).map((d) => d.hit), own = ingredients(g);
      const spoken = resolveDrug(m.heard);
      const other = spoken && spoken.generic.id !== g ? spoken : named.length && !named.some((h) => h.generic.id === g || ingredients(h.generic.id).some((i) => own.includes(i))) ? named[0] : null;
      if (other) push(m.id, "stop", "map-name:" + label, `The words say "${other.name}", not ${label}.`, { fix: { label: `Use ${other.name}`, name: other.name } });
      if (m.action !== "stop" && REFUSED.test(m.quote)) push(m.id, "stop", "src-refused:" + label, "The words sound like this was stopped or refused.");
    }
    if (m.action === "stop") continue;

    // missing pieces
    const topical = isTopical(m);
    if (!m.strength && !topical && G && !hit?.fixed && G.strengths.length > 1) push(m.id, "stop", "no-strength", "Strength wasn't said.", { field: "strength" });
    else if (!m.strength && !hit && !topical) push(m.id, "stop", "no-strength", "Strength wasn't said.", { field: "strength" });
    if (!m.freq) push(m.id, "stop", "no-freq", "How often wasn't said.", { field: "freq" });
    if (!m.duration && m.freq !== "STAT" && m.freq !== "SOS") push(m.id, "check", "no-duration", "Number of days wasn't said.", { field: "duration" });

    // numbers and frequency against the words
    const ok = (n: number) => said.has(n) || (m.source === "last" && lastNums.has(n)) || (heard && !!last && /same|wahi|vahi|continue|chalu|repeat|वही|चालू|same to same/i.test(m.quote) && lastNums.has(n));
    if (m.source !== "typed") {
      // The number has to belong to this medicine, not to its neighbour.
      const own = heard && locate(m.quote, T) ? numbersIn(m.quote) : said;
      const per = m.strength.replace(/(\/|per)\s*\d*\s*ml/i, "").replace(/\s*\+.*/, "");
      const isFixed = hit?.fixed && hit.fixed.replace(/\s/g, "") === m.strength.replace(/\s/g, "");
      if (m.strength && !ed("strength") && !isFixed) {
        const bad = numsOf(per).filter((n) => !ok(n) && !(ok(n / 1000)));
        const borrowed = numsOf(per).filter((n) => ok(n) && !own.has(n) && !own.has(n / 1000) && !lastNums.has(n));
        if (bad.length) push(m.id, "stop", "num-strength:" + m.strength, `I didn't hear ${bad.join(", ")}. Check the strength.`, { field: "strength" });
        else if (borrowed.length) push(m.id, "stop", "num-strength:" + m.strength, `${borrowed.join(", ")} was said, but not with ${label}. Check the strength.`, { field: "strength" });
      }
      if (heard && m.qty && !ed("qty")) {
        const bad = numsOf(m.qty).filter((n) => !own.has(n) && !lastNums.has(n));
        if (bad.length) push(m.id, /ml|puff|drop|unit/i.test(m.qty) ? "stop" : "check", "num-qty:" + m.qty, `I didn't hear ${m.qty} for ${label}. Check the amount.`, { field: "qty" });
      }
      if (m.duration && !ed("duration")) {
        const n = numsOf(m.duration)[0], d = days(m.duration);
        if (n !== undefined && !ok(n) && !(d && (ok(d) || ok(d / 7) || ok(d / 30) || (d === 7 && /week|haft|अठवाड|हफ्त|અઠવાડ/i.test(T)) || (d === 30 && /month|mahin|महीन|મહિન/i.test(T)))))
          push(m.id, /[஀-௿ఀ-౿ಀ-೿ঀ-৿]/.test(T) ? "check" : "stop", "num-duration:" + m.duration, `I didn't hear ${m.duration}. Check it.`, { field: "duration" });
      }
      if (heard && m.freq && !ed("freq") && freqAgrees(m.freq, freqCues(m.quote)) === false)
        push(m.id, "stop", "freq:" + m.freq, "How often doesn't match the words. Check it.", { field: "freq" });
    }
    // strength that isn't sold
    if (G && G.strengths.length && m.strength && !/%|ml/i.test(m.strength) && !topical && !/inj|syrup|susp/i.test(m.form)) {
      let n = numsOf(m.strength)[0];
      if (/\d\s*(g|gm)\b/i.test(m.strength)) n *= 1000;
      if (G.unit === "mg" && /mcg/i.test(m.strength)) n /= 1000;
      const wrongUnit = G.unit === "mcg" && /\dmg|\d mg/i.test(m.strength);
      if (wrongUnit) push(m.id, "stop", "unit:" + m.strength, `${g} is written in mcg, not mg.`, { field: "strength" });
      else if (n !== undefined && !G.strengths.includes(n)) push(m.id, "stop", "odd:" + m.strength, `${g} usually comes as ${G.strengths.join(", ")} ${G.unit}. Was ${m.strength} misheard?`, { field: "strength" });
    }
    const mg = doseMg(m), t = timesPerDay(m.freq);
    if (mg && G?.max && mg > G.max) push(m.id, "stop", `max:${mg}`, `${+mg.toFixed(1)} ${G.unit} at one time is more than I'd expect for ${g}.`, { field: "strength" });
    if (g === "paracetamol" && mg && t && mg * t > 4000) push(m.id, "stop", `daily:${mg * t}`, `This adds up to ${mg * t} mg of paracetamol a day. The usual adult limit is 4,000 mg.`);
    if (ingredients(g).includes("methotrexate") && m.freq && m.freq !== "WEEKLY") push(m.id, "stop", "mtx:" + m.freq, "Methotrexate for arthritis or psoriasis is once a week. Daily dosing can be fatal.", { field: "freq" });

    // children
    const tg = tagsOf(m), ing = ingredients(g);
    if (age !== null && age < 12 && !topical) {
      const w = numsOf(p.weight)[0];
      if (!w && G && ["paracetamol", "ibuprofen", "amoxicillin", "amoxicillin + clavulanic acid", "azithromycin", "cefixime"].includes(g)) push(m.id, "stop", "weight", "Add the child's weight so the dose can be checked.");
      if (w && mg) {
        const per = mg / w;
        const lim = ({ paracetamol: 15, ibuprofen: 10 } as Record<string, number>)[g];
        if (lim && per > lim * 1.1) push(m.id, "stop", `kg:${mg}:${w}`, `That is ${per.toFixed(0)} mg/kg a dose. The usual limit is ${lim} mg/kg.`);
        if (g === "amoxicillin" && t && per * t > 100) push(m.id, "stop", `kg:${mg}:${w}`, `That is ${(per * t).toFixed(0)} mg/kg a day. The usual limit is 90 mg/kg.`);
      }
    }
    if (age !== null && !topical) {
      if (age < 16 && ing.includes("aspirin")) push(m.id, "stop", "kid-aspirin", "Aspirin is avoided under 16 (Reye syndrome).");
      if (age < 12 && ing.includes("nimesulide")) push(m.id, "stop", "kid-nime", "Nimesulide is not allowed under 12 in India.");
      if (age < 8 && tg.has("tetracycline")) push(m.id, "stop", "kid-tetra", "Tetracyclines are usually avoided under 8 (tooth staining).");
      if (age < 12 && ing.includes("tramadol")) push(m.id, "stop", "kid-tram", "Tramadol is avoided under 12.");
      if (age < 18 && tg.has("quinolone")) push(m.id, "check", "kid-quin", "Fluoroquinolones are usually a second choice under 18.");
      if (age < 4 && ing.includes("chlorpheniramine") && ing.includes("phenylephrine")) push(m.id, "stop", "kid-cold", "This cold combination should not be used under 4.");
    }
    // pregnancy
    if (pregnant && !topical) {
      if (["methotrexate", "isotretinoin", "valproate", "raas", "statin", "tetracycline"].some((x) => tg.has(x)) || ing.includes("warfarin")) push(m.id, "stop", "preg", `${g} is generally avoided in pregnancy.`);
      else if (tg.has("nsaid") && !(ing.includes("aspirin") && mg && mg <= 150)) push(m.id, "stop", "preg", "NSAIDs are generally avoided in pregnancy, above all after 20 weeks.");
      else if (tg.has("quinolone")) push(m.id, "stop", "preg", "Fluoroquinolones are generally avoided in pregnancy.");
    }
    // allergies
    for (const [cls, re] of ALLERGY) if (re.test(allText)) {
      if (tg.has(cls)) push(m.id, "stop", "allergy:" + cls, `Allergy recorded: ${allergies.map((a) => a.text).join(", ")}. ${label} is in the same group.`);
      else if (cls === "penicillin" && tg.has("cephalosporin")) push(m.id, "check", "allergy:cross", "Penicillin allergy recorded. A small share of these patients also react to cephalosporins.");
    }
    for (const i of ing) if (i.length > 4 && allText.toLowerCase().includes(i) && !out.some((f) => f.id.startsWith(`${m.id}:allergy`))) push(m.id, "stop", "allergy:" + i, `Allergy to ${i} is recorded.`);
    // conditions
    if (tg.has("nsaid") && !topical && !(ing.includes("aspirin") && mg && mg <= 150)) {
      if (/\b(ckd|kidney|renal|creatinine)\b/.test(conditions)) push(m.id, "stop", "ckd", "NSAID with kidney disease on the note.");
      if (/ulcer|gi bleed|malena|melena/.test(conditions)) push(m.id, "stop", "ulcer", "NSAID with an ulcer or bleed on the note.");
      if (/dengue/.test(conditions)) push(m.id, "stop", "dengue", "NSAIDs are avoided when dengue is suspected (bleeding risk).");
    }
    if (tg.has("betablocker") && /asthma/.test(conditions)) push(m.id, "stop", "asthma", "Beta-blocker with asthma on the note.");
    // same ingredient twice
    if (!topical) for (const i of ing) {
      const o = seen.get(i);
      if (o && o.id !== m.id) push(m.id, "stop", `dup:${i}`, `${i[0].toUpperCase() + i.slice(1)} is also in ${o.brand || o.heard || genericOf(o)}.`);
      else seen.set(i, m);
    }
  }
  const nsaids = active.filter((m) => tagsOf(m).has("nsaid") && !isTopical(m) && !tagsOf(m).has("antiplatelet"));
  if (nsaids.length > 1 && genericOf(nsaids[0]) !== genericOf(nsaids[1])) push(nsaids[1].id, "stop", "two-nsaid", "Two NSAIDs together.");
  const pair = (a: (m: Med) => boolean, b: (m: Med) => boolean, key: string, msg: string, level: Flag["level"] = "stop") => {
    const sys = active.filter((m) => !isTopical(m)), x = sys.find(a), y = sys.find((m) => b(m) && m !== x);
    if (x && y) push(y.id, level, key, msg.replace("$a", x.brand || x.heard || genericOf(x)));
  };
  const tag = (t: string) => (m: Med) => tagsOf(m).has(t), ing = (i: string) => (m: Med) => ingredients(genericOf(m)).includes(i);
  pair(tag("nitrate"), tag("pde5"), "nit-pde5", "With $a this can cause a dangerous fall in blood pressure.");
  pair(tag("anticoagulant"), tag("nsaid"), "ac-nsaid", "With $a this raises bleeding risk.");
  pair(tag("raas"), tag("ksparing"), "raas-k", "With $a, potassium can rise. Check K+ and creatinine.", "check");
  pair(tag("methotrexate"), tag("sulfa"), "mtx-sulfa", "With $a this can cause severe marrow suppression.");
  pair(tag("statin"), ing("clarithromycin"), "statin-clari", "With $a, muscle injury risk rises.");
  pair(ing("clopidogrel"), (m) => ing("omeprazole")(m) || ing("esomeprazole")(m), "clop-ome", "This can weaken $a. Pantoprazole is the usual swap.", "check");
  pair(tag("ssri"), ing("tramadol"), "ssri-tram", "With $a, there is a serotonin and seizure risk.");
  pair(ing("warfarin"), (m) => tag("azole")(m) || ing("metronidazole")(m) || tag("sulfa")(m), "warf-inh", "This raises the effect of $a. INR will climb.");

  // medicines spoken but not written anywhere
  const written = [...v.meds.map((m) => `${m.heard} ${m.brand} ${m.generic} ${genericOf(m)}`), ...v.lines.map((l) => `${l.text} ${l.quote}`), ...v.dropped].join(" ").toLowerCase();
  const told = new Set<string>();
  for (const { hit } of drugsInText(T)) {
    if (told.has(hit.generic.id) || written.includes(hit.name) || written.includes(hit.generic.id)) continue;
    told.add(hit.generic.id);
    push("note", "check", "unwritten:" + hit.name, `"${hit.name}" was mentioned but isn't on the note.`, { fix: { label: "Add it", name: hit.name } });
  }
  const asksAllergy = active.some((m) => ["penicillin", "cephalosporin", "sulfa", "nsaid", "quinolone"].some((t) => tagsOf(m).has(t)) && !isTopical(m));
  if (asksAllergy && !v.lines.some((l) => l.section === "allergy") && !out.some((f) => f.id === "note:allergy-lost")) push("note", "check", "allergy-unasked", "Allergies weren't discussed. The slip will say \"not recorded\".");
  return out;
}
export const openStops = (flags: Flag[], acked: string[]) => flags.filter((f) => f.level === "stop" && !acked.includes(f.id));
/** When true, amber checks also hold up approval. One line to switch off. */
export const CHECKS_BLOCK = true;
/** Whole-slip gaps are blanks to fill; the rest are warnings. */
const rank = (f: Flag) => (f.level === "stop" ? (f.id.includes(":allergy:") ? 0 : isGap(f) ? 2 : 1) : isGap(f) ? 2 : 3);
/** Every open item, most dangerous first: allergy stops, other stops, blanks, then checks. */
export function openItems(flags: Flag[], acked: string[]): Flag[] {
  return flags.filter((f) => !acked.includes(f.id)).map((f, i) => ({ f, i })).sort((a, b) => rank(a.f) - rank(b.f) || a.i - b.i).map((x) => x.f);
}
/** Items that block approval. */
export const blocking = (items: Flag[]) => (CHECKS_BLOCK ? items : items.filter((f) => f.level === "stop"));
/** A changed medicine is a new question: forget every confirmation (and reason) given for the old one. */
export function forgetAcks<T extends { acked: string[]; reasons?: Record<string, string> }>(v: T, medId: string): T {
  const keep = (id: string) => !id.startsWith(medId + ":");
  const reasons = v.reasons && Object.fromEntries(Object.entries(v.reasons).filter(([k]) => keep(k)));
  return { ...v, acked: v.acked.filter(keep), ...(reasons ? { reasons } : {}) };
}
/** Gaps that need a value or a deliberate "leave blank". */
export const isGap = (f: Flag) => /:no-/.test(f.id) || f.target === "patient";
