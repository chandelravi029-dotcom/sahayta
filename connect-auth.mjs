// Run from your project folder:   node connect-auth.mjs   (safe to run again any time)
// (or point it at the folder that holds your .html pages:   node connect-auth.mjs ./pages)
//
// For every page it:
//   1. adds  <script src="sahayta-auth.js"></script>  before </body>  (login state)
//   2. adds  <script src="sahayta-layout.js"></script> after it on pages that have a header (same header + footer everywhere)
//   3. fixes the mistyped menu links (crisis_dashboarh..., communication_verfication..., etc.)
// Nothing else is touched. Originals are copied to _backup_before_auth/ first. Safe to run twice.
import fs from "fs";
import path from "path";

const dir = path.resolve(process.argv[2] || ".");
const SKIP = new Set(["auth.html", "forgot_password.html", "reset_password.html", "index.html"]); // these have their own scripts
const TAG = '<script src="sahayta-auth.js"></script>';
const LAYOUT_TAG = '<script src="sahayta-layout.js"></script>';
const LINK_FIXES = [
  ["crisis_dashboarh_homepage.html", "crisis_dashboard_homepage.html"],
  ["communication_verfication_centre.html", "communication_verification_centre.html"],
  ["communcation_verfication_centre.html", "communication_verification_centre.html"],
  ["community_verification_center.html", "communication_verification_centre.html"],
  ["emergency_preparedness_academy.html", "emergency_prepared_academy.html"],
];

for (const need of ["sahayta-auth.js", "sahayta-layout.js"]) {
  if (!fs.existsSync(path.join(dir, need))) {
    console.error(`✖ ${need} was not found in ${dir}\n  Copy it next to your .html pages first, then run this again.`);
    process.exit(1);
  }
}

const backupDir = path.join(dir, "_backup_before_auth");
const pages = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".html") && !SKIP.has(f));
let changed = 0;

for (const file of pages) {
  const full = path.join(dir, file);
  const original = fs.readFileSync(full, "utf8");
  let html = original;
  const notes = [];

  for (const [bad, good] of LINK_FIXES) {
    if (html.includes(bad)) { html = html.split(bad).join(good); notes.push(`fixed link ${bad}`); }
  }
  if (!html.includes("sahayta-auth.js")) {
    const idx = html.toLowerCase().lastIndexOf("</body>");
    html = idx === -1 ? html + `\n${TAG}\n` : html.slice(0, idx) + `  ${TAG}\n` + html.slice(idx);
    notes.push("added login script");
  }

  // same header + footer on every page that has one
  if (/<header[\s>]/i.test(html) && !html.includes("sahayta-layout.js")) {
    const m = html.match(/<script[^>]*src=["']sahayta-auth\.js["'][^>]*><\/script>/i);
    if (m) html = html.replace(m[0], `${m[0]}\n  ${LAYOUT_TAG}`);
    else { const idx = html.toLowerCase().lastIndexOf("</body>"); html = idx === -1 ? html + `\n${LAYOUT_TAG}\n` : html.slice(0, idx) + `  ${LAYOUT_TAG}\n` + html.slice(idx); }
    notes.push("added shared header/footer");
  }

  if (html !== original) {
    fs.mkdirSync(backupDir, { recursive: true });
    const bak = path.join(backupDir, file);
    if (!fs.existsSync(bak)) fs.writeFileSync(bak, original);
    fs.writeFileSync(full, html);
    changed++;
    console.log(`✔ ${file}: ${notes.join(", ")}`);
  } else {
    console.log(`• ${file}: already connected`);
  }
}
// any menu/footer link that still points at a page which does not exist in this folder
const missing = new Set();
for (const file of fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".html"))) {
  const html = fs.readFileSync(path.join(dir, file), "utf8");
  for (const m of html.matchAll(/href\s*=\s*["']([A-Za-z0-9_\-]+\.html)(?:[?#][^"']*)?["']/g)) {
    if (!fs.existsSync(path.join(dir, m[1]))) missing.add(`${file} -> ${m[1]}`);
  }
}
if (missing.size) console.log(`\n⚠ Links to pages that do not exist in this folder:\n  ${[...missing].join("\n  ")}`);

console.log(`\nDone — ${changed} page(s) updated${changed ? ", originals saved in _backup_before_auth/" : ""}.`);
