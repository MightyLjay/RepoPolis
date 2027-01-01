// Makes example questions out of the names in a project itself: a function "add_patient" → "How is a patient added?"
import { wordsOf } from "./purpose.ts";
import { askedPieces, relevantFiles, type WordIndex, wordsIn } from "./relevant.ts";
import type { RepoMap } from "./types.ts";
import { nameOfFile } from "./words.ts";

/** What people do with things, and how to say that it was done. Not "get" or "handle", which say little. */
const DONE = new Map(
  ("add added,apply applied,approve approved,assign assigned,book booked,borrow borrowed,build built,buy bought,calculate calculated,cancel cancelled,capture captured,check checked,choose chosen,clear cleared,collect collected," +
    "compute computed,convert converted,count counted,create created,deal dealt,delete deleted,deposit deposited,detect detected,display displayed,download downloaded,draw drawn,edit edited,encrypt encrypted,decrypt decrypted,export exported," +
    "extract extracted,fetch fetched,filter filtered,find found,generate generated,highlight highlighted,import imported,insert inserted,issue issued,like liked,load loaded,make made,merge merged,move moved,open opened,parse parsed," +
    "pay paid,pick picked,place placed,play played,plot plotted,predict predicted,print printed,publish published,read read,record recorded,refresh refreshed,register registered,remove removed,render rendered,return returned,rotate rotated," +
    "save saved,scan scanned,schedule scheduled,scrape scraped,search searched,select selected,sell sold,send sent,share shared,shuffle shuffled,solve solved,sort sorted,spawn spawned,split split,store stored,submit submitted,swap swapped," +
    "tokenize tokenized,train trained,transfer transferred,translate translated,update updated,upload uploaded,validate validated,verify verified,withdraw withdrawn,write written")
    .split(",").map((pair) => pair.split(" ") as [string, string]),
);
/** There's one of these in most projects, so it's "the board" and not "a board". */
const ONLY_ONE = /^(board|camera|cart|cursor|database|deck|game|grid|maze|model|player|score|screen|snake|window|world)$/;
const THE_ONE = /^(best|closest|first|highest|largest|last|latest|longest|lowest|main|nearest|next|shortest|smallest|whole)$/;
const NOT_COUNTED = /^(content|data|info|information|input|money|music|output|stock|syntax|text|traffic|weather)$/;
/** Things too, and not only something you do: "add_book". */
const THING_TOO = /^(book|record|store)$/;
/** Other names this short are mostly cut off, such as "stu" for a student. */
const SHORT = /^(bid|bill|bot|bug|bus|car|cat|day|dog|fee|fly|gem|job|log|map|pet|tag|tax)$/, LETTERS = /^(bmi|csv|gif|gpa|otp|pdf|pin|sms)$/i;
/** After one of these, a name says how or where: "load_data_from_file". */
const FROM_HERE = /^(after|and|as|at|before|between|by|for|from|if|in|into|of|on|or|to|using|when|with)$/;
/** Words that say too little, are cut short, or are about the parts of a window instead of what the project does. */
const VAGUE = new Set(("all anim appt arg args array back bar base bin bit bits bool bottom box btn button buttons byte bytes callback cell char class cls code component components config connect ctx css current default div double down element elements end event events field fields file files flag float form frame front " +
  "func function functions get gui handler head header html icon img index init instance int item items json key keys label layout left line list listener loader menu method middle msg name nav new node nodes num number nums obj object objects old option options page panel param params " +
  "path props rand random rear ref result results right row rows self set show start stat state status stop str string strings stuff tab table tail temp test tests thing things time tmp top type uid up val value values var variable variables view widget widgets xml").split(" "));
/** "plot_tree_interactive" says how, after the thing. */
const SAYS_HOW = /(?<!^(arch|dr|h|ol|nat))ive$|(?:ful|less|ously)$/;
/** A part of the screen called "IssueCard" is a card for an issue. Nobody issues a card there. */
const THING_FIRST = /^(Count|Deal|Display|Issue|Like|Place|Play|Record|Return|Share|Store)(?=[A-Z])/;
/** In a project with more functions than this, a thing has to be in the names of two. Otherwise it's a small part of the whole. */
const FEW = 40;
/** Each one looks through every file, and a big project has thousands of functions. */
const TRIED = 24;

interface Idea { question: string; verb: string; thing: string; shared?: string; lines: number }

const partsOf = (name: string) => wordsOf(name.slice(name.lastIndexOf(":") + 1)).split(" ");

/** "insertRow" → "How is a row inserted?" null when the name doesn't say that something is done to something. `shared` is the word that all names in the file start with. */
function askAbout(name: string, shared?: string, words = partsOf(name)): { question: string; verb: string; thing: string } | null {
  const at = words[0] === shared ? 1 : 0;
  if (!DONE.has(words[at])) return null;
  const rest = words.slice(at + 1), end = rest.findIndex((w) => FROM_HERE.test(w));
  const object = end < 0 ? rest : rest.slice(0, end), thing = object.at(-1);
  const isWord = (w: string) => LETTERS.test(w) || SHORT.test(w) || (/^[a-z]{4,}$/.test(w) && /[aeiouy]/.test(w) && !VAGUE.has(w) && (!DONE.has(w) || THING_TOO.test(w)));
  if (!thing || object.length > 2 || !object.every(isWord) || /ed$|(?<!^(book|build|draw|list|meet|paint|rat|r|sett|train))ing$/.test(thing) || SAYS_HOW.test(thing)) return null;
  const said = object.map((w) => (LETTERS.test(w) ? w.toUpperCase() : w)).join(" ");
  const many = /[^su]s$/.test(thing), article = many || NOT_COUNTED.test(thing) ? "" : ONLY_ONE.test(thing) || (object[1] && THE_ONE.test(object[0])) ? "the " : /^([aeio]|SMS)/.test(said) ? "an " : "a ";
  return { question: `How ${many ? "are" : "is"} ${article}${said} ${DONE.get(words[at])}?`, verb: words[at], thing: wordsIn(thing).join(" ") };
}

/** Questions about what a project does itself, for when the usual ones don't fit it. Each one leads to the function or the file it was made from. */
export function ownQuestions(map: RepoMap, own: WordIndex["known"], most: number): string[] {
  const ideas: Idea[] = [], named = new Map<string, number>();
  let functions = 0;
  for (const { file, name, inside } of own) {
    for (const word of new Set([...name, ...inside.keys()])) named.set(word, (named.get(word) ?? 0) + Math.max(inside.get(word) ?? 0, 1));
    const drawn = /^(javascript|typescript|tsx|vue|svelte|astro)$/.test(file.language) && THING_FIRST;
    const pieces = (file.symbols ?? []).filter((s) => (s.kind === "function" || s.kind === "method") && !(drawn && drawn.test(s.name)));
    // A small website often has a page for everything you can do: "add_book.php".
    const page = drawn && drawn.test(nameOfFile(file.path)) ? null : askAbout(nameOfFile(file.path).replace(/\..*$/, ""));
    if (page) ideas.push({ ...page, lines: file.lines });
    functions += pieces.length;
    // In C, the names often start with the same word: "editorInsertRow", "editorMoveCursor".
    const parts = pieces.map((s) => partsOf(s.name)), starts = new Map<string, number>();
    for (const [first] of parts) starts.set(first, (starts.get(first) ?? 0) + 1);
    const shared = pieces.length > 3 ? [...starts].find(([, times]) => times > pieces.length / 2)?.[0] : undefined;
    for (const [i, { name, lines }] of pieces.entries()) {
      const idea = askAbout(name, shared, parts[i]);
      if (idea) ideas.push({ ...idea, shared, lines });
    }
  }
  const often = ({ thing }: Idea) => named.get(thing) ?? 0;
  // What a project is about is in many names: a hospital has "add_patient", "load_patients" and "search_patients".
  const worthAsking = ideas.filter((i) => functions <= FEW || often(i) > 1).sort((a, b) => often(b) - often(a) || b.lines - a.lines);
  const chosen: Idea[] = [], poor = new Set<string>();
  let tries = 0;
  const leadsThere = ({ question, shared }: Idea) => {
    if (poor.has(question) || tries++ >= TRIED) return false;
    const file = relevantFiles(map, question, 1)[0]?.file;
    // A website often has two of these: "createPost" for the browser and "createPost" for the server.
    const pieces = file ? askedPieces(map, question, file) : [];
    // The answer only says "Look at add_patient on line 62" when it's about one or two pieces.
    const names = file ? [nameOfFile(file.path).replace(/\..*$/, ""), ...(pieces.length <= 2 ? pieces.map((s) => s.name) : [])] : [];
    const found = names.some((name) => askAbout(name, shared)?.question === question);
    if (!found) poor.add(question);
    return found;
  };
  // Three questions about three things say more than three about one.
  for (const isNew of [
    (i: Idea) => !chosen.some((c) => c.thing === i.thing || c.verb === i.verb),
    (i: Idea) => !chosen.some((c) => c.thing === i.thing),
    (i: Idea) => !chosen.some((c) => c.verb === i.verb),
  ]) for (const idea of worthAsking) if (chosen.length < most && isNew(idea) && leadsThere(idea)) chosen.push(idea);
  return chosen.map((c) => c.question);
}
