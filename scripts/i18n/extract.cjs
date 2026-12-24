/** Every English text the web app can show. `node scripts/i18n/extract.cjs --check` fails if a language is missing one. */
const ts = require("typescript"), fs = require("fs");
const { files, CONTENT, isPhrase } = require("./config.cjs");
const LANGS = ["fr", "ar", "ar-MA"];
function extract() {
  const out = new Map();
  const add = (k, f) => { if (/\p{L}/u.test(k) && !out.has(k)) out.set(k, f); };
  for (const f of files()) {
    const sf = ts.createSourceFile(f, fs.readFileSync(f, "utf8"), 99, true, f.endsWith("x") ? 4 : 3);
    const content = CONTENT.test(f);
    const strings = (n) => { if (ts.isStringLiteralLike(n)) add(n.text, f); else if (ts.isConditionalExpression(n)) { strings(n.whenTrue); strings(n.whenFalse); } else if (ts.isBinaryExpression(n) || ts.isParenthesizedExpression(n)) ts.forEachChild(n, strings); };
    (function v(n) {
      if (ts.isImportDeclaration(n) || ts.isTypeNode(n)) return;
      if (ts.isCallExpression(n) && /^(tx|txMark|txRich)$/.test(n.expression.getText()) && n.arguments[0]) strings(n.arguments[0]);
      else if (ts.isNewExpression(n) && /Error$/.test(n.expression.getText())) for (const a of n.arguments ?? []) if (ts.isStringLiteralLike(a) && isPhrase(a.text)) add(a.text, f);
      if (content && ts.isStringLiteralLike(n) && !ts.isPropertyAssignment(n.parent) | (ts.isPropertyAssignment(n.parent) && n.parent.initializer === n && !/^(id|key|kind|type|emoji|glyph|slug|icon|href|url|category|track|src|color|accent)$/.test(n.parent.name.getText())) && /\p{L}{2}/u.test(n.text) && (/\s/.test(n.text) ? isPhrase(n.text) : /^[A-Z]/.test(n.text)) && !ts.isLiteralTypeNode(n.parent)) add(n.text, f);
      ts.forEachChild(n, v);
    })(sf);
  }
  for (const k of JSON.parse(fs.readFileSync("src/i18n/ui/server-text.json", "utf8"))) add(k, "server");
  return out;
}
module.exports = { extract, LANGS };
if (require.main === module) {
  const all = extract(); let bad = 0;
  if (process.argv[2] === "--list") { console.log(JSON.stringify([...all], null, 0)); return; }
  for (const l of LANGS) { const d = JSON.parse(fs.readFileSync(`src/i18n/ui/${l}.json`, "utf8")); const miss = [...all.keys()].filter((k) => !(k in d) && !(k + "_other" in d)); bad += miss.length; console.log(l, all.size - miss.length, "of", all.size); if (miss.length) console.log("  missing:", miss.slice(0, 5)); }
  if (process.argv[2] === "--check" && bad) process.exit(1);
}
