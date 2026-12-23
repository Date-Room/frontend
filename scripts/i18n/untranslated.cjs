/** Lists places that show text which does not pass through tx, for a person to judge: names and typed-in text must stay as they are. */
const ts = require("typescript"), fs = require("fs"); const { files, CONTENT } = require("./config.cjs");
const cfg = ts.parseJsonConfigFileContent(ts.readConfigFile("tsconfig.app.json", ts.sys.readFile).config, ts.sys, ".");
const prog = ts.createProgram(cfg.fileNames, { ...cfg.options, noEmit: true }); const ck = prog.getTypeChecker();
const want = process.argv.slice(2); const list = (want.length ? want : files().filter((f) => !CONTENT.test(f)));
const isStr = (t) => { const p = t.isUnion() ? t.types : [t]; return p.some((x) => x.flags & (ts.TypeFlags.StringLike)); };
for (const f of list) { const sf = prog.getSourceFile(require("path").resolve(f)); if (!sf) continue; const out = [];
  const done = (e) => /^\(?(tx|txRich|t|i18n\.t)\(/.test(e.getText());
  const each = (e, why) => { if (ts.isParenthesizedExpression(e)) return each(e.expression, why); if (ts.isConditionalExpression(e)) { each(e.whenTrue, why); each(e.whenFalse, why); return; } if (ts.isBinaryExpression(e) && /&&/.test(e.operatorToken.getText())) return each(e.right, why); if (ts.isBinaryExpression(e) && /\?\?|\|\|/.test(e.operatorToken.getText())) { each(e.left, why); each(e.right, why); return; } if (done(e) || ts.isJsxElement(e)) return; if (!isStr(ck.getTypeAtLocation(e))) return; out.push(`  ${sf.getLineAndCharacterOfPosition(e.getStart()).line + 1} ${why} ${e.getText().replace(/\s+/g, " ").slice(0, 100)}`); };
  (function v(n) { if (ts.isJsxExpression(n) && n.expression) { if (ts.isJsxAttribute(n.parent)) { const a = n.parent.name.getText(); if (/^(placeholder|title|aria-label|alt|label|description|subtitle|sub|body|hint|heading|note|cta|text|caption|tagline|message|kicker|line|name)$/.test(a)) each(n.expression, a + "="); } else each(n.expression, "shown"); }
    if (ts.isCallExpression(n) && /^(toast(\.\w+)?|set\w*(Error|Message|Notice|Note|Status))$/.test(n.expression.getText()) && n.arguments[0]) each(n.arguments[0], n.expression.getText());
    if (ts.isCallExpression(n) && /^(tx|txRich)$/.test(n.expression.getText()) && n.arguments[1] && ts.isObjectLiteralExpression(n.arguments[1])) for (const p of n.arguments[1].properties) if (ts.isPropertyAssignment(p) && /label|title|name|note|line|text/i.test(p.name.getText())) { each(p.initializer, "value " + p.name.getText() + ":"); }
    ts.forEachChild(n, v); })(sf);
  if (out.length) console.log(f + "\n" + out.join("\n")); }
