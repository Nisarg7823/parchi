// macOS only, nothing to install:  osascript -l JavaScript scripts/janaushadhi-text.jxa.js "$PWD/data/janaushadhi.pdf" "$PWD/data/janaushadhi.txt"
// Writes one product per line: <serial no.> <drug code> <name>. The PDF's own text runs rows together, so each piece is placed by where it sits on the page.
ObjC.import("PDFKit"); ObjC.import("Foundation");
function run(args) {
  const doc = $.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(args[0])), out = [];
  for (let i = 0; i < doc.pageCount; i++) {
    const page = doc.pageAtIndex(i), lines = page.selectionForRect(page.boundsForBox(0)).selectionsByLine, nums = [], names = [];
    for (let k = 0; k < lines.count; k++) {
      const b = lines.objectAtIndex(k).boundsForPage(page), t = ObjC.unwrap(lines.objectAtIndex(k).string).replace(/\s+/g, " ").trim(), x = b.origin.x, y = b.origin.y;
      if (!t) continue;
      if (x < 155) { if (/^[\d ]+$/.test(t)) nums.push({ x, y, t }); else if (/^\d+ \d+ \D/.test(t)) out.push(t); }
      else if (x < 430) names.push({ x, y, t });
    }
    const rows = [];
    for (const n of nums.sort((a, b) => b.y - a.y || a.x - b.x)) { const r = rows.find((q) => Math.abs(q.y - n.y) < 4); if (r) r.no += " " + n.t; else rows.push({ y: n.y, no: n.t, name: [] }); }
    // a name belongs to the lowest row that starts at or above it
    for (const n of names.sort((a, b) => b.y - a.y || a.x - b.x)) { const r = rows.filter((q) => q.y > n.y - 4).pop(); if (r) r.name.push(n.t); }
    for (const r of rows) out.push(r.no + " " + r.name.join(" "));
  }
  $(out.join("\n") + "\n").writeToFileAtomicallyEncodingError(args[1], true, 4, null);
  return out.length + " lines";
}
