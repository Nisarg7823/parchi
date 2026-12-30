import { blankMed, blankVisit, type Med, type Visit } from "./types";
const m = (o: Partial<Med>): Med => ({ ...blankMed(), form: "tablet", ...o });
export const SAMPLE_LAST = (): Visit => ({
  ...blankVisit(), id: "sample-last", at: new Date(Date.now() - 31 * 864e5).toISOString(), approvedAt: new Date(Date.now() - 31 * 864e5).toISOString(),
  patient: { name: "Ramesh Solanki", age: "56", sex: "M", weight: "78 kg", phone: "", pregnant: false },
  lines: [
    { id: "s1", section: "vital", text: "BP 148/92", quote: "", status: "present", source: "typed" },
    { id: "s2", section: "history", text: "HbA1c 7.4", quote: "", status: "present", source: "typed" },
  ],
  meds: [
    m({ brand: "Glycomet", heard: "Glycomet", generic: "metformin", strength: "500 mg", qty: "1 tablet", freq: "1-0-1", timing: "after food", duration: "30 days" }),
    m({ brand: "Telma", heard: "Telma", generic: "telmisartan", strength: "40 mg", qty: "1 tablet", freq: "1-0-0", timing: "", duration: "30 days" }),
    m({ brand: "Atorva", heard: "Atorva", generic: "atorvastatin", strength: "10 mg", qty: "1 tablet", freq: "0-0-1", timing: "", duration: "30 days" }),
  ],
});
export const SAMPLES: { title: string; tests: string; patient: { name: string; age: string; sex: string; weight?: string }; text: string; last?: boolean }[] = [
  { title: "Fever, Hinglish", tests: "Strength never spoken", patient: { name: "Kavita Sharma", age: "34", sex: "F" },
    text: "Haan bataiye kya takleef hai? Doctor sahab teen din se bukhar aa raha hai, badan dard bhi hai. Khansi? Nahi khansi nahi hai. Ulti ek baar hui thi kal. Kal maine Crocin li thi ghar pe. Koi dawai se allergy? Nahi, kuch nahi. Sugar BP? Nahi. Theek hai, temperature 101 hai, BP 110 by 70. Gala thoda red hai. Viral fever lagta hai. Dolo likh raha hoon, din mein teen baar khaane ke baad, paanch din. Aur Pan 40 subah khaali pet, paanch din. Paani zyada piyo, aaram karo. Agar kahin se khoon aaye ya bahut kamzori lage toh turant aana. CBC karwa lo. Paanch din baad dikhana." },
  { title: "Allergy trap", tests: "Penicillin allergy said in passing", patient: { name: "Imran Shaikh", age: "42", sex: "M" },
    text: "Throat pain since 4 days, fever also. Swallowing mein dard hota hai. Achha, pehle kabhi aisa hua? Haan doctor, last year hua tha, tab ek injection diya tha penicillin ka toh poore body pe rash aa gaya tha. Okay. Saans ki takleef? Nahi. Mooh kholo. Tonsils are enlarged with pus. Temp 100.4. Acute tonsillitis hai. Augmentin 625 subah shaam khaane ke baad 5 din. Combiflam jab dard ho tab. Garam paani ke gargle karo. 5 din baad aana." },
  { title: "Diabetes follow-up", tests: "\"Same medicines, but change one\"", patient: { name: "Ramesh Solanki", age: "56", sex: "M" }, last: true,
    text: "Kaise ho Ramesh bhai? Theek hoon, bas raat ko pair mein jalan hoti hai. Report laaye? Haan. HbA1c 8.2 aaya hai, pehle 7.4 tha. BP 138 by 84. Weight 78. Dawai time pe le rahe ho? Haan, kabhi raat wali miss ho jaati hai. Meri maa ko bhi sugar thi. Chakkar ya paseena? Nahi. Same dawai continue karo, bas Glycomet 500 ki jagah 1000 kar do, subah shaam khaane ke baad. Ek mahina. Creatinine aur urine microalbumin karwa lena. Pair roz check karna, nange pair mat chalna. Ek mahine baad milte hain." },
  { title: "Child, corrected dose", tests: "Doctor changes the dose mid-sentence", patient: { name: "Aarav Patel", age: "4", sex: "M", weight: "15 kg" },
    text: "Baby ko do din se khansi aur naak beh rahi hai, kal raat bukhar tha 100.5. Kha pi raha hai? Haan thoda kam. Saans tez? Nahi. Loose motion? Nahi. Meri saas ko TB thi do saal pehle. Achha. Weight 15 kilo. Chest clear hai, throat normal, ears normal. Viral URTI hai. Mummy boli antibiotic de do doctor, nahi antibiotic ki zaroorat nahi hai abhi. Calpol syrup 250 mg per 5 ml, 5 ml, nahi 4 ml do, bukhar ho tabhi, chhe ghante ka gap rakhna. Nasal saline drops. Saans tez chale ya kuch na piye toh turant lao. 3 din baad dikhao." },
  { title: "Knee pain, Gujarati", tests: "Gujarati script, painkiller with kidney disease", patient: { name: "Hansaben Desai", age: "67", sex: "F" },
    text: "ઘૂંટણમાં દુખાવો છે, છ મહિનાથી. દાદરા ચઢતાં વધારે દુખે છે. બીજી કોઈ બીમારી? હા, BP છે અને ડોક્ટરે કહ્યું હતું કે kidney થોડી નબળી છે, creatinine 1.8 હતું. ડાયાબિટીસ? ના, ડાયાબિટીસ નથી. BP 146/88. Knee માં crepitus છે, સોજો નથી. Osteoarthritis છે. Zerodol P લખું છું, સવારે અને રાત્રે જમ્યા પછી, 5 દિવસ. Shelcal 500 દિવસમાં એક વાર, એક મહિનો. X-ray knee કરાવજો. પલાંઠી વાળીને ના બેસતા. 2 અઠવાડિયા પછી બતાવજો." },
];
