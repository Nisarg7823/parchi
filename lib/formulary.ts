// A small, hand-written list of common Indian OPD medicines.
// It is used only to catch likely mistakes. It is not a prescribing reference.
// generic | class tags | marketed strengths | highest plausible single dose | unit (mg unless given)
const G = `
paracetamol||125,250,500,650,1000|1000
ibuprofen|nsaid|100,200,400,600|800
diclofenac|nsaid|25,50,75,100|100
aceclofenac|nsaid|100,200|200
naproxen|nsaid|250,500|500
etoricoxib|nsaid|60,90,120|120
ketorolac|nsaid|10|30
mefenamic acid|nsaid|50,100,250,500|500
nimesulide|nsaid|50,100|100
aspirin|nsaid,antiplatelet|75,150,325|650
tramadol|opioid|50,100|100
amoxicillin|penicillin|125,250,500|1000
amoxicillin + clavulanic acid|penicillin|228.5,375,457,625,1000|1000
ampicillin|penicillin|250,500|1000
cloxacillin|penicillin|250,500|1000
cefixime|cephalosporin|50,100,200,400|400
cefpodoxime|cephalosporin|50,100,200|400
cefuroxime|cephalosporin|125,250,500|500
cephalexin|cephalosporin|125,250,500|1000
ceftriaxone|cephalosporin|250,500,1000,2000|2000
azithromycin|macrolide,qt|100,200,250,500|1000
clarithromycin|macrolide,qt|250,500|500
doxycycline|tetracycline|100|200
ciprofloxacin|quinolone,qt|250,500,750|750
levofloxacin|quinolone,qt|250,500,750|750
ofloxacin|quinolone,qt|100,200,400|400
norfloxacin|quinolone|400|400
moxifloxacin|quinolone,qt|400|400
ofloxacin + ornidazole|quinolone,nitroimidazole||
metronidazole|nitroimidazole|200,400,500|2000
sulfamethoxazole + trimethoprim|sulfa|240,480,960|960
nitrofurantoin||50,100|100
linezolid||600|600
fluconazole|azole|50,100,150,200|400
itraconazole|azole|100,200|400
terbinafine||250,500|500
acyclovir||200,400,800|800
albendazole||400|400
ivermectin||3,6,12|24
pantoprazole|ppi|20,40|80
omeprazole|ppi|10,20,40|40
rabeprazole|ppi|10,20|20
esomeprazole|ppi|20,40|40
famotidine||20,40|40
ranitidine||150,300|300
domperidone|qt|10|20
pantoprazole + domperidone|ppi||
rabeprazole + domperidone|ppi||
omeprazole + domperidone|ppi||
ondansetron|qt|2,4,8|8
dicyclomine||10,20|20
dicyclomine + paracetamol|||
hyoscine||10,20|20
loperamide||2|4
cetirizine|antihistamine|5,10|10
levocetirizine|antihistamine|2.5,5|5
fexofenadine|antihistamine|30,60,120,180|180
loratadine|antihistamine|10|10
chlorpheniramine|antihistamine|2,4|4
pheniramine|antihistamine|25,50|50
montelukast||4,5,10|10
levocetirizine + montelukast|antihistamine||
salbutamol|||
budesonide|steroid||
formoterol + budesonide|steroid||
salmeterol + fluticasone|steroid||
levosalbutamol + ipratropium|||
ambroxol + levosalbutamol + guaifenesin|||
prednisolone|steroid|5,10,20,40|60
methylprednisolone|steroid|4,8,16,32|32
dexamethasone|steroid|0.5,2,4,8|8
deflazacort|steroid|6,12,24,30|30
chlorpheniramine + paracetamol + phenylephrine|antihistamine||
cetirizine + paracetamol + phenylephrine|antihistamine||
metformin|metformin|250,500,750,850,1000|1000
glimepiride|sulfonylurea|0.5,1,2,3,4|4
gliclazide|sulfonylurea|30,40,60,80|120
glimepiride + metformin|sulfonylurea,metformin||
sitagliptin||25,50,100|100
sitagliptin + metformin|metformin||
vildagliptin||50,100|100
vildagliptin + metformin|metformin||
teneligliptin||20|20
linagliptin||5|5
dapagliflozin||5,10|10
empagliflozin||10,25|25
pioglitazone||7.5,15,30|45
voglibose||0.2,0.3|0.3
insulin|||
telmisartan|raas|20,40,80|80
losartan|raas|25,50,100|100
olmesartan|raas|10,20,40|40
ramipril|raas|1.25,2.5,5,10|10
enalapril|raas|2.5,5,10,20|20
telmisartan + hydrochlorothiazide|raas||
telmisartan + amlodipine|raas||
amlodipine||2.5,5,10|10
cilnidipine||5,10,20|20
nifedipine||10,20,30,60|60
atenolol|betablocker|25,50,100|100
metoprolol|betablocker|12.5,25,50,100|200
propranolol|betablocker|10,20,40,80|80
bisoprolol|betablocker|1.25,2.5,5,10|10
hydrochlorothiazide||12.5,25|50
chlorthalidone||6.25,12.5,25|50
furosemide||20,40|80
torsemide||5,10,20,40|40
spironolactone|ksparing|25,50,100|100
atorvastatin|statin|5,10,20,40,80|80
rosuvastatin|statin|5,10,20,40|40
clopidogrel|antiplatelet|75,150,300|300
aspirin + clopidogrel|nsaid,antiplatelet||
warfarin|anticoagulant|1,2,3,5|10
acenocoumarol|anticoagulant|1,2,3,4|8
apixaban|anticoagulant|2.5,5|10
rivaroxaban|anticoagulant|2.5,10,15,20|20
isosorbide dinitrate|nitrate|5,10|20
isosorbide mononitrate|nitrate|10,20,30,60|60
nitroglycerin|nitrate|0.5,2.6,6.4|6.4
sildenafil|pde5|20,25,50,100|100
tadalafil|pde5|5,10,20|20
levothyroxine||12.5,25,37.5,50,62.5,75,88,100,112,125,137,150|200|mcg
carbimazole||5,10,20|40
methotrexate|methotrexate|2.5,5,7.5,10,15|25
hydroxychloroquine|qt|200,300,400|400
allopurinol||100,300|300
febuxostat||40,80|80
colchicine||0.5|1
escitalopram|ssri|5,10,20|20
sertraline|ssri|25,50,100|200
fluoxetine|ssri|10,20,40,60|60
amitriptyline||10,25,50,75|75
clonazepam|benzo|0.25,0.5,1,2|2
alprazolam|benzo|0.25,0.5,1|1
gabapentin||100,300,400|800
pregabalin||25,50,75,150,300|300
valproate|valproate|200,250,300,500|1000
carbamazepine||100,200,300,400|400
levetiracetam||250,500,750,1000|1500
phenytoin||50,100,300|300
folic acid||0.4,1,5|5
ferrous ascorbate + folic acid|||
calcium carbonate + vitamin d3|||
cholecalciferol|||
vitamin b complex|||
mecobalamin||500,1500|1500|mcg
vitamin c||500|1000
multivitamin|||
zinc||10,20,50|50
oral rehydration salts|||
betahistine||8,16,24|24
cinnarizine||25,75|75
prochlorperazine||5|10
tranexamic acid||250,500|1000
tranexamic acid + mefenamic acid|nsaid||
norethisterone||5|10
progesterone||100,200,300|400
dydrogesterone||10|20
tamsulosin||0.4|0.4
isotretinoin|isotretinoin|5,10,20,30|40
ibuprofen + paracetamol|nsaid||
diclofenac + paracetamol|nsaid||
aceclofenac + paracetamol|nsaid||
aceclofenac + paracetamol + serratiopeptidase|nsaid||
nimesulide + paracetamol|nsaid||
mefenamic acid + paracetamol|nsaid||
mefenamic acid + dicyclomine|nsaid||
tramadol + paracetamol|opioid||
povidone iodine|||
mupirocin|||
clotrimazole|||
clobetasol|||
fusidic acid|||
framycetin|||
permethrin|||
xylometazoline|||
oxymetazoline|||
antacid|||
`;
// brand = generic @ fixed strength, when the brand comes in only one common strength
const B = `
dolo,crocin,calpol,pacimol,metacin=paracetamol
combiflam=ibuprofen + paracetamol@400 mg + 325 mg
brufen=ibuprofen
voveran,voltaren=diclofenac
volini=diclofenac
zerodol,hifenac=aceclofenac
zerodol p,hifenac p=aceclofenac + paracetamol@100 mg + 325 mg
zerodol sp=aceclofenac + paracetamol + serratiopeptidase@100 mg + 325 mg + 15 mg
meftal=mefenamic acid
meftal spas=mefenamic acid + dicyclomine@250 mg + 10 mg
meftal p=mefenamic acid + paracetamol
nise=nimesulide
sumo=nimesulide + paracetamol@100 mg + 325 mg
ultracet=tramadol + paracetamol@37.5 mg + 325 mg
nucoxia=etoricoxib
ecosprin,disprin=aspirin
augmentin,clavam,moxikind cv,advent=amoxicillin + clavulanic acid
mox,novamox=amoxicillin
taxim o,zifi=cefixime
monocef=ceftriaxone
ceftum=cefuroxime
sporidex=cephalexin
azithral,azee,azithro=azithromycin
ciplox,cifran=ciprofloxacin
levoflox,loxof=levofloxacin
zanocin,oflox=ofloxacin
zenflox oz,oflox oz=ofloxacin + ornidazole@200 mg + 500 mg
flagyl,metrogyl=metronidazole
septran,bactrim,cotrimoxazole,co trimoxazole=sulfamethoxazole + trimethoprim
niftran=nitrofurantoin
forcan,zocon=fluconazole
candiforce=itraconazole
zentel=albendazole
ivecop=ivermectin
pan,pantocid,pantop=pantoprazole
pan d,pantop d=pantoprazole + domperidone@40 mg + 30 mg
omez=omeprazole
omez d=omeprazole + domperidone
razo=rabeprazole
razo d=rabeprazole + domperidone@20 mg + 30 mg
nexpro=esomeprazole
rantac,aciloc=ranitidine
domstal=domperidone
emeset,vomikind,ondem=ondansetron
cyclopam=dicyclomine + paracetamol@20 mg + 500 mg
buscopan=hyoscine
digene,gelusil=antacid
cetzine,okacet=cetirizine
levocet,teczine=levocetirizine
allegra=fexofenadine
montair=montelukast
montair lc,montek lc=levocetirizine + montelukast@5 mg + 10 mg
avil=pheniramine
asthalin=salbutamol
budecort=budesonide
foracort=formoterol + budesonide
seroflo=salmeterol + fluticasone
duolin=levosalbutamol + ipratropium
ascoril ls=ambroxol + levosalbutamol + guaifenesin
wysolone,omnacortil=prednisolone
medrol=methylprednisolone
sinarest=chlorpheniramine + paracetamol + phenylephrine
cheston cold=cetirizine + paracetamol + phenylephrine
glycomet,glyciphage=metformin
glycomet gp=glimepiride + metformin
amaryl=glimepiride
diamicron=gliclazide
januvia=sitagliptin
janumet,istamet=sitagliptin + metformin
galvus=vildagliptin
galvus met=vildagliptin + metformin
trajenta=linagliptin
forxiga=dapagliflozin
jardiance=empagliflozin
telma=telmisartan
telma h=telmisartan + hydrochlorothiazide
telma am=telmisartan + amlodipine
losar,repace=losartan
olmezest=olmesartan
cardace=ramipril
envas=enalapril
amlong,amlokind,stamlo,amlopres=amlodipine
cilacar=cilnidipine
aten,tenormin=atenolol
metolar,met xl=metoprolol
ciplar,inderal=propranolol
concor=bisoprolol
lasix=furosemide
dytor=torsemide
aldactone=spironolactone
atorva,storvas,lipitor=atorvastatin
rosuvas,rozavel,crestor=rosuvastatin
clopilet,deplatt,plavix=clopidogrel
deplatt a=aspirin + clopidogrel
sorbitrate=isosorbide dinitrate
eliquis=apixaban
xarelto=rivaroxaban
acitrom=acenocoumarol
warf=warfarin
viagra=sildenafil
thyronorm,eltroxin,thyrox=levothyroxine
neomercazole=carbimazole
folitrax=methotrexate
hcqs=hydroxychloroquine
zyloric=allopurinol
febutaz=febuxostat
nexito,cipralex=escitalopram
tryptomer=amitriptyline
clonotril,rivotril,lonazep=clonazepam
alprax=alprazolam
gabapin=gabapentin
lyrica,pregalin=pregabalin
encorate,valparin=valproate
tegretol,mazetol=carbamazepine
levipil=levetiracetam
eptoin=phenytoin
shelcal=calcium carbonate + vitamin d3
folvite=folic acid
orofer xt=ferrous ascorbate + folic acid
uprise d3,calcirol=cholecalciferol
becosules=vitamin b complex
limcee=vitamin c
zincovit=multivitamin
electral,ors=oral rehydration salts
nurokind=mecobalamin
vertin=betahistine
stugeron=cinnarizine
stemetil=prochlorperazine
primolut n=norethisterone
susten=progesterone
duphaston=dydrogesterone
urimax=tamsulosin
betadine=povidone iodine
t bact=mupirocin
candid=clotrimazole
tenovate=clobetasol
fucidin=fusidic acid
soframycin=framycetin
otrivin=xylometazoline
nasivion=oxymetazoline
pcm=paracetamol
acetaminophen=paracetamol
co amoxiclav,amoxiclav,amoxyclav=amoxicillin + clavulanic acid
amoxycillin=amoxicillin
thyroxine=levothyroxine
frusemide=furosemide
b complex=vitamin b complex
vitamin d3,vitamin d=cholecalciferol
`;

export type Generic = { id: string; tags: string[]; strengths: number[]; max: number; unit: string };
export const GENERICS = new Map<string, Generic>();
for (const l of G.trim().split("\n")) {
  const [id, tags, st, max, unit] = l.split("|");
  GENERICS.set(id, { id, tags: tags ? tags.split(",") : [], strengths: st ? st.split(",").map(Number) : [], max: max ? Number(max) : 0, unit: unit || "mg" });
}
/** Where a name comes from. No level means the hand-written, reviewed list. "confirmed": a doctor in this clinic confirmed it once. "listed": an imported list that nobody has reviewed. */
export type Level = "confirmed" | "listed";
export type Hit = { name: string; generic: Generic; brand: boolean; fixed: string; level?: Level };
const NAMES = new Map<string, Hit>();
for (const g of GENERICS.values()) NAMES.set(g.id, { name: g.id, generic: g, brand: false, fixed: "" });
const NOT_BRANDS = new Set(["pcm", "acetaminophen", "co amoxiclav", "amoxiclav", "amoxyclav", "amoxycillin", "thyroxine", "frusemide", "ors", "azithro", "cotrimoxazole", "co trimoxazole", "b complex", "vitamin d3", "vitamin d"]);
for (const l of B.trim().split("\n")) {
  const [names, rest] = l.split("=");
  const [gid, fixed = ""] = rest.split("@");
  const g = GENERICS.get(gid);
  if (!g) throw new Error("formulary: unknown generic " + gid);
  for (const n of names.split(",")) NAMES.set(n, { name: n, generic: g, brand: !NOT_BRANDS.has(n), fixed });
}
export const ALL_NAMES = [...NAMES.keys()]; // reviewed and confirmed names only. The text matching below uses this, never the imported list.

// ---- imported and confirmed names ----
const LISTED = new Map<string, Hit>();
/** The warning group a name's ending adds. It can only add one, never take one away. */
export const endingTags = (ing: string): string[] => [/cillin\b/.test(ing) && "penicillin", /^(cef|ceph)/.test(ing) && "cephalosporin", /floxacin$/.test(ing) && "quinolone"].filter(Boolean) as string[];
const sameParts = (a: string, b: string) => a.split(" + ").sort().join("|") === b.split(" + ").sort().join("|");
/** The rules for these ingredients: a reviewed entry if there is one, otherwise a bare one with only the warning groups the ingredients carry. No strengths, and no highest dose is ever made up. */
export function genericFor(comp: string): Generic {
  const parts = comp.toLowerCase().split(/\s*\+\s*/).map((x) => x.trim()).filter(Boolean);
  const id = parts.join(" + "), known = GENERICS.get(id) || [...GENERICS.values()].find((g) => g.id.includes("+") && parts.length > 1 && sameParts(g.id, id));
  if (known) return known;
  const tags = new Set<string>();
  for (const i of parts) { GENERICS.get(i.replace(/^s-/, ""))?.tags.forEach((t) => tags.add(t)); endingTags(i).forEach((t) => tags.add(t)); }
  return { id, tags: [...tags], strengths: [], max: 0, unit: "mg" };
}
/** An ingredient the reviewed list has rules for. */
export const isReviewed = (ing: string) => GENERICS.has(ing);
/** Install the imported names: { name: "ingredient + ingredient" }. They are found by resolveDrug (so they can be checked), and nowhere else. */
let EXTRA: string[] = [];
export function setListed(brands: Record<string, string>, extraIngredients: string[] = []) {
  LISTED.clear(); EXTRA = extraIngredients;
  const made = new Map<string, Generic>();
  for (const [name, comp] of Object.entries(brands)) {
    if (NAMES.has(name)) continue;
    const g = made.get(comp) || genericFor(comp); made.set(comp, g);
    LISTED.set(name, { name, generic: g, brand: true, fixed: "", level: "listed" });
  }
}
export const listedCount = () => LISTED.size;
/** The names a doctor in this clinic confirmed. They behave like reviewed names, using their ingredient's rules, and are found in text. */
export function setConfirmed(items: { name: string; generic: string }[]) {
  for (const it of items) {
    const name = cleanName(it.name); if (!name || (NAMES.has(name) && !NAMES.get(name)!.level)) continue;
    if (!NAMES.has(name)) ALL_NAMES.push(name);
    NAMES.set(name, { name, generic: genericFor(it.generic), brand: true, fixed: "", level: "confirmed" });
    LISTED.delete(name);
  }
  tails = null; bySound = null;
}
/** What a doctor may pick as the ingredient of a name we don't know: the reviewed ingredients, and the ones only the imported list has. */
export const ingredientChoices = (): string[] => [...new Set([...GENERICS.keys()].filter((g) => !g.includes("+")).concat(EXTRA))].sort();
const FORM_WORDS = /\b(tab|tabs|tablet|tablets|cap|caps|capsule|capsules|syp|syrup|susp|suspension|inj|injection|gel|cream|ointment|drops?|inhaler|spray|lotion|sachet|forte|sr|xr|er|cr|mr|plus|ds|od|duo|wala|wali|mg|mcg|ml|gm|g|iu)\b/g;

export function cleanName(s: string) {
  return s.toLowerCase().replace(/[-_.\/()]/g, " ").replace(/(?<![a-z])\d+/g, " ").replace(FORM_WORDS, " ").replace(/\s+/g, " ").trim();
}
/** Same ingredients in any order, "+", "and" or "/" between them. */
function byIngredients(s: string): Hit | undefined {
  const parts = s.toLowerCase().split(/\s*(?:\+|\/|,| and )\s*/).map(cleanName).filter(Boolean).sort();
  if (parts.length < 2) return;
  const key = parts.join("|");
  for (const g of GENERICS.values()) if (g.id.includes("+") && g.id.split(" + ").sort().join("|") === key) return NAMES.get(g.id);
}
export function resolveDrug(raw: string): Hit | undefined {
  if (!raw) return;
  const multi = byIngredients(raw);
  if (multi) return multi;
  const n = cleanName(raw);
  if (!n) return;
  const find = (k: string) => NAMES.get(k) ?? LISTED.get(k); // reviewed and confirmed first, then the imported list
  if (find(n)) return find(n);
  // "dolo tablet for fever" -> dolo; but "telma x" must not silently become telma
  const bare = n.replace(/\d+/g, "").replace(/\s+/g, " ").trim(); // "dolo650"
  if (find(bare)) return find(bare);
  if (INDIC.test(raw)) return drugsInText(raw)[0]?.hit;
  const first = n.replace(/\s+(ka|ki|ke|for|at|to)\b.*$/, "");
  return find(first);
}
export function lev(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 3) return 9;
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    p = c;
  }
  return p[b.length];
}
/** Close spellings, offered to the doctor and never applied silently. */
export function suggestDrug(raw: string): string[] {
  const n = cleanName(raw);
  if (n.length < 4) return [];
  const lim = n.length >= 8 ? 2 : n.length >= 6 ? 2 : 1;
  return ALL_NAMES.map((x) => [lev(n, x), x] as const).filter(([d, x]) => d <= lim && x.length >= 4).sort((a, b) => a[0] - b[0]).slice(0, 3).map(([, x]) => x);
}
export function searchDrug(q: string): Hit[] {
  const n = q.toLowerCase().trim();
  if (n.length < 2) return [];
  const rank = (a: string, b: string) => Number(b.startsWith(n)) - Number(a.startsWith(n)) || a.length - b.length;
  const own = ALL_NAMES.filter((x) => x.includes(n)).sort(rank).slice(0, 7).map((x) => NAMES.get(x)!);
  if (own.length >= 7 || n.length < 3) return own;
  const more = [...LISTED.keys()].filter((x) => x.includes(n)).sort(rank).slice(0, 7 - own.length).map((x) => LISTED.get(x)!); // listed names fill what is left, marked as such
  return [...own, ...more];
}
export const ingredients = (g: string) => g.toLowerCase().split(" + ").map((s) => s.trim()).filter(Boolean);

// ---- medicine names written in Indian scripts ----
// The scripts share one layout, 0x80 apart, so one table covers Gujarati, Hindi, Tamil, Telugu, Bengali and Kannada.
const CONS = "k kh g gh n ch chh j jh n t th d dh n t th d dh n n p f b bh m y r r l l l v sh sh s h".split(" ");
export function roman(w: string): string {
  let out = "", bare = false;
  for (const ch of w.normalize("NFC")) {
    const c = ch.codePointAt(0)!;
    if (c < 0x900 || c > 0xd7f) { if (bare) out += "a"; bare = false; out += ch; continue; }
    const o = (c - 0x900) % 0x80;
    if (o >= 0x15 && o <= 0x39) { if (bare) out += "a"; out += CONS[o - 0x15]; bare = true; continue; }
    if (o === 0x4d || o === 0x3c) { if (o === 0x4d) bare = false; continue; } // joined letters
    const v = o <= 0x14 && o >= 0x05 ? o : o >= 0x3e && o <= 0x4c ? o - 0x38 : 0;
    const vowel = v ? ({ 5: "a", 6: "a", 7: "i", 8: "i", 9: "u", 10: "u", 11: "ri", 13: "e", 14: "e", 15: "e", 16: "e", 17: "o", 18: "o", 19: "o", 20: "o" } as Record<number, string>)[v] || "" : "";
    if (vowel) { out += vowel; bare = false; } else if (o >= 0x01 && o <= 0x03) { if (bare) out += "a"; bare = false; out += "n"; }
  }
  return out;
}
/** How a name sounds: consonants only, with letters that sound alike made the same. */
const sound = (s: string) => {
  const x = s.toLowerCase().replace(/[^a-z]/g, "").replace(/ph/g, "f").replace(/x/g, "ks").replace(/ck|q/g, "k").replace(/c(?=[eiy])/g, "s").replace(/ch+/g, "C").replace(/c/g, "k").replace(/sh/g, "s").replace(/([gkjtdb])h/g, "$1").replace(/w/g, "v").replace(/z/g, "j").replace(/g(?=[ei])/g, "j");
  return (/^[aeiou]/.test(x) ? "a" : "") + x.replace(/[aeiouy]/g, "").replace(/h/g, "").replace(/(.)\1+/g, "$1");
};
const flat = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "").replace(/c(?=[eiy])/g, "s").replace(/ee|ea|y/g, "i").replace(/oo/g, "u").replace(/ph/g, "f").replace(/([gkjtdb])h/g, "$1").replace(/z/g, "j").replace(/w/g, "v").replace(/(.)\1+/g, "$1");
const LETTER: Record<string, string> = { di: "d", pi: "p", ech: "h", hech: "h", espi: "sp", elsi: "lc", em: "am", eem: "am", o: "o", ti: "t", jipi: "gp", elasi: "lc", elesi: "lc", esapi: "sp" };
/** Second words of known names, such as the "spas" in "meftal spas". Without them the shorter, different medicine is picked. */
let tails: Set<string> | null = null;
const isTail = (r: string) => !!LETTER[r] || (tails ||= new Set(ALL_NAMES.filter((n) => !n.includes("+")).flatMap((n) => n.split(" ").slice(1)).filter((w) => w.length > 2))).has(r);
let bySound: Map<string, string[]> | null = null;
export function indicDrug(words: string[]): string | null {
  const r = words.map(roman), joined = r.map((w, i) => (i ? LETTER[w] ?? w : w)).join(" ");
  if (NAMES.has(joined) && !AMBIGUOUS.has(joined)) return joined;
  if (!bySound) { bySound = new Map(); for (const n of ALL_NAMES) if (!n.includes("+") && !AMBIGUOUS.has(n)) { const k = sound(n); bySound.set(k, [...(bySound.get(k) || []), n]); } }
  const near = (bySound.get(sound(joined)) || []).filter((n) => n.split(" ").length === words.length || words.length === 1);
  const f = flat(joined);
  // Short names must match on their vowels too; long ones may differ a little.
  const ok = near.map((n) => [lev(flat(n), f), n] as const).filter(([d, n]) => (sound(n).length >= 4 ? d <= 3 : sound(n).length === 3 ? d <= 1 : d === 0 && n.length >= 4)).sort((a, b) => a[0] - b[0]);
  return ok[0]?.[1] ?? null;
}
const INDIC = /[\u0900-\u0d7f]/;

const AMBIGUOUS = new Set(["pan", "mox", "advent", "zinc", "warf", "aten", "candid", "insulin", "sumo", "antacid", "multivitamin", "vitamin c", "vitamin d", "ors", "pause"]);
/** Medicine names that appear in free text. Longest names win, so "telma h" is not also "telma". */
export function drugsInText(text: string): { hit: Hit; index: number; length: number }[] {
  const low = text.toLowerCase().replace(/-/g, " ");
  const out: { hit: Hit; index: number; length: number }[] = [];
  const taken: [number, number][] = [];
  for (const n of [...ALL_NAMES].sort((a, b) => b.length - a.length)) {
    if (AMBIGUOUS.has(n) || n.includes("+")) continue;
    let i = -1;
    while ((i = low.indexOf(n, i + 1)) >= 0) {
      const e = i + n.length;
      if (/[\p{L}\p{M}]/u.test(low[i - 1] || " ") || /[\p{L}\p{M}]/u.test(low[e] || " ")) continue;
      if (taken.some(([a, b]) => i < b && e > a)) continue;
      taken.push([i, e]);
      out.push({ hit: NAMES.get(n)!, index: i, length: n.length });
    }
  }
  if (INDIC.test(text)) {
    const w = [...text.matchAll(/[\p{L}\p{M}]+/gu)];
    for (let i = 0; i < w.length; i++) {
      if (!INDIC.test(w[i][0])) continue;
      for (const n of [3, 2, 1]) {
        const part = w.slice(i, i + n);
        if (part.length < n || (n > 1 && part.some((x, k) => k && !isTail(roman(x[0]))))) continue;
        const name = indicDrug(part.map((x) => x[0]));
        if (!name) continue;
        const last = part[n - 1];
        out.push({ hit: NAMES.get(name)!, index: w[i].index!, length: last.index! + last[0].length - w[i].index! });
        i += n - 1; break;
      }
    }
  }
  return out.sort((a, b) => a.index - b.index);
}
