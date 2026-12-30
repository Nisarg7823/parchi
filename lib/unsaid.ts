// What a slip will still need, worked out while the patient is in the chair.
import { drugsInText } from "./formulary";
import { freqCues, hasAllergyTalk } from "./text";

export type Need = { label: string; done: boolean };
const DAYS = /(\d+|ek|do|teen|char|chaar|paanch|panch|chhe|saat|das|one|two|three|four|five|six|seven|ten)\s*-?\s*(din|day|days|week|weeks|hafte|hafta|month|months|mahin\S*)|[०-९૦-૯\d]+\s*(दिन|दिवस|દિવસ|हफ्त|અઠવાડ|महीन|મહિન)|एक मही|એક મહિ|ek mahina/i;
const REVIEW = /\b(review|follow ?up|come back|dobara|phir (aana|dikhana)|baad (\S+ )?(aana|aao|dikha\S*|milte|milna|mil)|wapas (aana|dikhana))\b|बाद (आना|दिखा)|પછી (આવ|બતાવ)/i;

export function needs(t: string): Need[] {
  const out: Need[] = [{ label: "Allergies", done: hasAllergyTalk(t) }];
  const found = drugsInText(t), seen = new Set<string>();
  found.forEach((d, i) => {
    if (seen.has(d.hit.generic.id)) return;
    seen.add(d.hit.generic.id);
    const after = t.slice(d.index + d.length, found[i + 1]?.index ?? t.length).slice(0, 140);
    if (!freqCues(after).size) return void (out.length < 6 && out.push({ label: `${d.hit.name}: how often`, done: false }));
    if (!d.hit.fixed && d.hit.generic.strengths.length > 1 && !/^\W*\d{1,4}/.test(after.trimStart().slice(0, 14)) && !/\d+\s*(mg|mcg)/i.test(after)) out.push({ label: `${d.hit.name}: strength`, done: false });
  });
  if (found.length) out.push({ label: "Number of days", done: DAYS.test(found.length ? t.slice(found[0].index) : t) });
  out.push({ label: "When to come back", done: REVIEW.test(t) });
  return out;
}
