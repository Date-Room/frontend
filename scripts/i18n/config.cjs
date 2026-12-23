/** What counts as text for users. The admin console and the legal pages stay in English. */
const fs = require("fs"), path = require("path");
const SKIP = /(\.test\.|\.d\.ts$|^src\/(pages\/admin|components\/admin|test|i18n)\/|^src\/components\/ui\/(?!dialog|sheet|toaster|sonner)|^src\/pages\/(Terms|Privacy|ChildSafety)\.tsx$|^src\/lib\/(admin|countries|locale)\b)/;
/** Files that are only content: every readable string in them is text for users. */
const CONTENT = /^src\/lib\/(content|activities\/(openBook|truthOrDare|thisOrThat|oneHasToGo|closer|pickADoor|rankIt|guacamole|twoTruths|questionDeck|the36Questions|hotSeat|twentyOneQuestions)|connectionIntentSeed|appConfigSeed|ambiance|squadGames)\.ts$/;
function files(dir = "src", out = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.posix.join(dir, f.name);
    if (f.isDirectory()) files(p, out);
    else if (/\.tsx?$/.test(p) && !SKIP.test(p)) out.push(p);
  }
  return out;
}
const CSSY = /(^|\s)-?(text|bg|flex|grid|rounded|border|px|py|pt|pb|mt|mb|mx|my|inline|absolute|relative|w|h|gap|font|items|justify|shadow|opacity|transition|hover|sm|md|lg|z|inset|top|left|right|bottom|object|animate|max|min|space|ring)(-[\w[\].%/#]+|:\S+)(\s|$)|rgba?\(|gradient\(|^\s*(M|m)[\d.-]+[\s,]|[{};]|^\/|^https?:|^\w+\/\w+|\d(px|ms|rem|vh)\b/;
/** A readable phrase, as opposed to an id, class list or address. */
const isPhrase = (t) => /\p{L}{2}/u.test(t) && /\S\s+\S/.test(t) && !CSSY.test(t) && !/^[a-z]+([A-Z]\w*)?$/.test(t);
module.exports = { files, CONTENT, SKIP, CSSY, isPhrase };
