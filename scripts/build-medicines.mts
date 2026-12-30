// npm run build-medicines
// Reads data/ (git ignores it) and writes public/medicines.json, the only thing that is committed. See data/README.md for the two source files.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { buildMedicines } from "../lib/medicine-build";

const need = (p: string) => { if (!existsSync(p)) { console.error(`Missing ${p}. See data/README.md.`); process.exit(1); } return p; };
let ja: string;
if (existsSync("data/janaushadhi.txt")) ja = readFileSync("data/janaushadhi.txt", "utf8");
else { try { ja = execFileSync("pdftotext", ["-layout", need("data/janaushadhi.pdf"), "-"], { encoding: "utf8", maxBuffer: 1 << 28 }); } catch (e) { console.error("Couldn't turn the PDF into text (is pdftotext installed?). Put its text in data/janaushadhi.txt instead."); process.exit(1); } }
const { file, report } = buildMedicines(ja, readFileSync(need("data/indian_medicine_data.csv"), "utf8"));
const j = report.janAushadhi;
console.log(`Jan Aushadhi: ${j.rows} rows, ${j.read} read, dropped ${JSON.stringify(j.dropped)}, ${j.ingredients} ingredients accepted`);
console.log(`Brand list: ${report.brands.rows} rows, ${report.brands.kept} brand names kept, dropped ${JSON.stringify(report.brands.dropped)}`);
if (j.read < j.rows * 0.5) { console.error(`Fewer than half of the Jan Aushadhi rows could be read (${j.read} of ${j.rows}). The file's layout is probably not what the script expects. Nothing was written.`); process.exit(1); }
if (!report.brands.kept) { console.error("No brand names were kept. Nothing was written."); process.exit(1); }
writeFileSync("public/medicines.json", JSON.stringify(file));
console.log(`Wrote public/medicines.json (${(JSON.stringify(file).length / 1024).toFixed(0)} KB before compression)`);
