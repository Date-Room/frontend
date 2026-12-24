/**
 * Two people in one room can use different languages, so saved and shared
 * data must never hold translated text. This follows every value passed to
 * emit, send, post and the like back to where it came from, and lists any that
 * comes out of tx(): directly, through a constant, or through a helper.
 */
const ts = require("typescript"), path = require("path");
const { files } = require("./config.cjs");
/** On-screen notices only; nothing here leaves the browser. */
const LOCAL = /^src\/lib\/mpesaFlow\.ts$/;
let bad = 0;
const cfg=ts.parseJsonConfigFileContent(ts.readConfigFile('tsconfig.app.json',ts.sys.readFile).config,ts.sys,'.');const prog=ts.createProgram(cfg.fileNames,{...cfg.options,noEmit:true});const ck=prog.getTypeChecker();
const memo=new Map();function tainted(sym,d=0){if(!sym||d>4)return false;if(sym.flags&ts.SymbolFlags.Alias)sym=ck.getAliasedSymbol(sym);if(memo.has(sym))return memo.get(sym);memo.set(sym,false);let r=false;for(const x of sym.declarations||[]){if(!/\/src\//.test(x.getSourceFile().fileName)||/i18n\/tx/.test(x.getSourceFile().fileName))continue;const b=ts.isVariableDeclaration(x)?x.initializer:ts.isFunctionDeclaration(x)?x.body:null;if(b&&uses(b,d+1,ts.isFunctionDeclaration(x)))r=true}memo.set(sym,r);return r}
function uses(n,d){let r=false;(function v(m){if(r||ts.isJsxElement(m)||ts.isJsxSelfClosingElement(m))return;if(ts.isCallExpression(m)&&/^(tx|txRich|t|i18n\.t)$/.test(m.expression.getText())){r=true;return}if(ts.isIdentifier(m)&&!(ts.isPropertyAccessExpression(m.parent)&&m.parent.name===m)&&!(ts.isPropertyAssignment(m.parent)&&m.parent.name===m)){const s=ck.getSymbolAtLocation(m);if(s&&(s.flags&(ts.SymbolFlags.Variable|ts.SymbolFlags.Function|ts.SymbolFlags.Alias))){const t=ck.getTypeAtLocation(m);const str=(t.flags&ts.TypeFlags.StringLike)||t.isUnion()&&t.types.some(x=>x.flags&ts.TypeFlags.StringLike)||t.getCallSignatures().some(c=>c.getReturnType().flags&ts.TypeFlags.StringLike);if(str&&tainted(s,d))r=true}}ts.forEachChild(m,v)})(n);return r}
for(const f of files()){const sf=prog.getSourceFile(path.resolve(f));if(!sf||LOCAL.test(f))continue;(function v(n){if(ts.isCallExpression(n)&&/(^|\.)(emit\w*|send\w*|publish\w*|post|patch|put|commit\w*|broadcast|mutate(Async)?|setItem|setState|updateState|pushEvent|log\w*Event|recordEvent|update\w*|save\w*|create\w*)$/.test(n.expression.getText())&&!/createContext|createPortal|createElement/.test(n.expression.getText())){for(const a of n.arguments)if(!ts.isFunctionLike(a)&&uses(a,0))bad++,console.log(f,sf.getLineAndCharacterOfPosition(n.getStart()).line+1,n.expression.getText(),a.getText().replace(/\s+/g,' ').slice(0,170))}ts.forEachChild(n,v)})(sf)}

if (bad) process.exit(1);
