// A stand-in for Gemini, for testing the app without a key. It answers from a script and can be told to fail.
import http from "node:http";
const L = (section, text, quote, status = "present") => ({ section, text, quote, status });
const M = (o) => ({ quote: "", heard: "", brand: "", generic: "", strength: "", form: "tablet", qty: "", freq: "", timing: "", duration: "", note: "", action: "start", ...o });
const P = { name: "", age: "", sex: "", weight: "", pregnant: false };
const DRAFTS = [
  ["Dolo likh raha", { patient: P, lines: [L("complaint", "Fever x 3 days", "teen din se bukhar aa raha hai"), L("complaint", "Body ache", "badan dard bhi hai"), L("complaint", "Cough", "Nahi khansi nahi hai", "denied"), L("history", "Took Crocin at home yesterday", "Kal maine Crocin li thi"), L("allergy", "No known drug allergy", "Koi dawai se allergy? Nahi, kuch nahi", "denied"), L("vital", "Temp 101 F", "temperature 101 hai"), L("vital", "BP 110/70", "BP 110 by 70"), L("exam", "Throat congested", "Gala thoda red hai"), L("exam", "Chest clear", "chest is clear on both sides"), L("diagnosis", "Viral fever", "Viral fever lagta hai", "unsure"), L("test", "CBC", "CBC karwa lo"), L("advice", "Drink more water, rest", "Paani zyada piyo, aaram karo"), L("advice", "Return at once if any bleeding or marked weakness", "Agar kahin se khoon aaye ya bahut kamzori lage toh turant aana"), L("followup", "Review in 5 days", "Paanch din baad dikhana")],
    meds: [M({ heard: "Dolo", brand: "Dolo", generic: "paracetamol", freq: "TDS", timing: "after food", duration: "5 days", quote: "Dolo likh raha hoon, din mein teen baar khaane ke baad, paanch din" }), M({ heard: "Pan", brand: "Pan", generic: "pantoprazole", strength: "40 mg", freq: "1-0-0", timing: "empty stomach", duration: "5 days", quote: "Pan 40 subah khaali pet, paanch din" })] }],
  ["Augmentin 625", { patient: P, lines: [L("complaint", "Throat pain x 4 days", "Throat pain since 4 days"), L("allergy", "Penicillin injection: rash all over", "injection diya tha penicillin ka toh poore body pe rash aa gaya tha"), L("exam", "Tonsils enlarged with pus", "Tonsils are enlarged with pus"), L("vital", "Temp 100.4 F", "Temp 100.4"), L("diagnosis", "Acute tonsillitis", "Acute tonsillitis hai"), L("followup", "Review in 5 days", "5 din baad aana")],
    meds: [M({ heard: "Augmentin 625", brand: "Augmentin", generic: "amoxicillin + clavulanic acid", strength: "625 mg", freq: "1-0-1", timing: "after food", duration: "5 days", quote: "Augmentin 625 subah shaam khaane ke baad 5 din" }), M({ heard: "Combiflam", brand: "Combiflam", generic: "ibuprofen + paracetamol", freq: "SOS", note: "for pain", quote: "Combiflam jab dard ho tab" })] }],
  ["Ramesh bhai", { patient: P, lines: [L("complaint", "Burning in feet at night", "raat ko pair mein jalan hoti hai"), L("history", "Mother: diabetes", "Meri maa ko bhi sugar thi"), L("history", "HbA1c 8.2, was 7.4", "HbA1c 8.2 aaya hai, pehle 7.4 tha"), L("vital", "BP 138/84", "BP 138 by 84"), L("test", "Creatinine, urine microalbumin", "Creatinine aur urine microalbumin karwa lena"), L("advice", "Check feet daily, no walking barefoot", "Pair roz check karna, nange pair mat chalna"), L("followup", "Review in 1 month", "Ek mahine baad milte hain")],
    meds: [M({ heard: "Glycomet", brand: "Glycomet", generic: "metformin", strength: "1000 mg", freq: "1-0-1", timing: "after food", duration: "1 month", action: "continue", quote: "Glycomet 500 ki jagah 1000 kar do, subah shaam khaane ke baad" }), M({ heard: "Telma", brand: "Telma", generic: "telmisartan", strength: "40 mg", qty: "1 tablet", freq: "1-0-0", duration: "30 days", action: "continue", quote: "Same dawai continue karo" }), M({ heard: "Atorva", brand: "Atorva", generic: "atorvastatin", strength: "10 mg", qty: "1 tablet", freq: "0-0-1", duration: "30 days", action: "continue", quote: "Same dawai continue karo" })] }],
  ["Calpol syrup", { patient: P, lines: [L("complaint", "Cough, runny nose x 2 days", "do din se khansi aur naak beh rahi hai"), L("diagnosis", "Viral URTI", "Viral URTI hai")], meds: [M({ heard: "Calpol", brand: "Calpol", generic: "paracetamol", strength: "250 mg/5 ml", form: "syrup", qty: "4 ml", freq: "SOS", note: "for fever, 6 hours apart", quote: "Calpol syrup 250 mg per 5 ml, 5 ml, nahi 4 ml do, bukhar ho tabhi" })] }],
  ["Zerodol P", { patient: P, lines: [L("complaint", "Knee pain x 6 months", "ઘૂંટણમાં દુખાવો છે, છ મહિનાથી"), L("history", "Kidney function reduced, creatinine 1.8", "kidney થોડી નબળી છે, creatinine 1.8 હતું"), L("vital", "BP 146/88", "BP 146/88"), L("diagnosis", "Osteoarthritis", "Osteoarthritis છે")], meds: [M({ heard: "Zerodol P", brand: "Zerodol P", generic: "aceclofenac + paracetamol", freq: "1-0-1", timing: "after food", duration: "5 days", quote: "Zerodol P લખું છું, સવારે અને રાત્રે જમ્યા પછી, 5 દિવસ" }), M({ heard: "Shelcal 500", brand: "Shelcal", generic: "calcium carbonate + vitamin d3", strength: "500 mg", freq: "OD", duration: "1 month", quote: "Shelcal 500 દિવસમાં એક વાર, એક મહિનો" })] }],
  ["", { patient: P, lines: [L("complaint", "Cough x 2 days", "do din se khansi hai")], meds: [] }],
];
let clip = 0, down = false;
const SPEECH = ["do din se khansi hai", "Cetzine 10 raat ko 3 din"];
const seen = [];
http.createServer((req, res) => {
  let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => {
    const send = (s, j) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(j)); };
    if (req.url === "/down") { down = true; return send(200, {}); } if (req.url === "/up") { down = false; return send(200, {}); } if (req.url === "/seen") return send(200, seen);
    const model = req.url.split("/").pop().split(":")[0], j = JSON.parse(b), sys = j.systemInstruction.parts[0].text, user = j.contents[0].parts[0].text || "";
    seen.push([model, Object.keys(j.generationConfig || {})]);
    const ok = (x) => setTimeout(() => send(200, { candidates: [{ content: { parts: [{ text: "thinking", thought: true }, { text: typeof x === "string" ? x : JSON.stringify(x) }] } }] }), 250);
    if (down) return send(429, { error: "quota" });
    if (sys.startsWith("Transcribe")) return ok(SPEECH[Math.min(clip++, 1)]);
    if (model === "gemini-3.6-flash" && process.env.SLOW) return void setTimeout(() => ok({ lines: [], meds: [], facts: [] }), 20000);
    if (model === "gemini-3.6-flash") return send(429, { error: "quota" });
    if (j.generationConfig?.responseFormat) return send(400, { error: "unknown field" });
    if (sys.startsWith("Translate")) return ok({ lines: JSON.parse(user).map((l, i) => (i === 0 ? "ज़्यादा पानी पिएं, आराम करें" : l.includes("5") ? "7 दिन बाद दिखाएं" : "खून आए तो तुरंत आएं")) });
    if (sys.startsWith("You audit")) return ok({ facts: user.includes("Dolo likh raha") ? [{ quote: "Ulti ek baar hui thi kal", fact: "Vomited once yesterday", section: "complaint", critical: false, in_note: "absent" }, { quote: "seene mein dard", fact: "Chest pain", section: "complaint", critical: true, in_note: "absent" }] : [] });
    return ok(DRAFTS.find(([k]) => user.includes(k))[1]);
  });
}).listen(4010, () => console.log("mock on 4010"));
