// The same document in more than one language: "README.md", "README-de.md" and "README.zh-CN.md", or "docs/en/start.md" and
// "docs/fr/start.md". Six languages of one page would fill a whole answer.
import type { RepoFile, RepoMap } from "./types.ts";

const CODES = "ar az bg bn ca cn cs da de el es et fa fi fr gu hi hr hu hy ja jp ka kk km kn ko kr lt lv ml mr ne nl pl pt ptbr ro ru si sk sl sq sr sv sw ta te th tr tw ua uk ur uz vi zh zhcn zhtw";
/** These can be a word or a name too: "user-id.md" isn't "user.md" in Indonesian. They only count next to another language. */
const UNSURE = "af am as be bs cy eo eu ga gl he hk id is it kh ku la lb lo mk mn ms mt my nb nn no pa so tl ug yo zu";
const NAMES = "arabic basque brazilian-portuguese bulgarian catalan chinese czech danish dutch farsi finnish french german greek hebrew hindi hungarian indonesian italian japanese korean norwegian persian polish portuguese romanian russian spanish swedish thai turkish ukrainian vietnamese";
const any = (words: string) => words.replaceAll(" ", "|");
const LANGUAGE = `(?:${any(CODES)}|${any(UNSURE)}|en)(?:[-_](?:[a-z]{2}|hans|hant|latn|cyrl|419))?|${any(NAMES)}|english`;
const IN_ITS_NAME = new RegExp(`^(.+?)[-_.](${LANGUAGE})(\\.\\w+)$`, "i"), A_FOLDER = new RegExp(`^(?:${LANGUAGE})$`, "i");
const SURE = new RegExp(`^(?:(?:${any(CODES)}|en)(?:[-_].+)?|${any(NAMES)}|english)$`, "i");

interface Version {
  path: string;
  /** Empty when the path doesn't say it: "README.md". */
  language: string;
}

/** "docs/fr/start.md" → "docs/start.md" and "fr" */
function versionOf(path: string): Version & { page: string } {
  const folders = path.split("/"), name = folders.pop()!;
  const [, start, inName, ending] = IN_ITS_NAME.exec(name) ?? [];
  const sure = folders.findIndex((f) => SURE.test(f)), i = inName ? -1 : sure >= 0 ? sure : folders.findIndex((f) => A_FOLDER.test(f)), language = inName ?? folders[i] ?? "";
  const around = language ? folders.filter((f, at) => at !== i && !/^(translations?|i18n|l10n|locales?)$/i.test(f)) : folders;
  return { path, language: language.toLowerCase(), page: [...around, inName ? start + ending : name].join("/").toLowerCase() };
}

const found = new WeakMap<RepoMap, Map<string, string>>();

/** For every translation the document to show instead of it: the English one, or else the one that doesn't say its language. */
export function translationsIn(map: RepoMap): Map<string, string> {
  const known = found.get(map);
  if (known) return known;
  const pages = new Map<string, Version[]>();
  for (const { path, language } of map.files) {
    if (language !== "markdown") continue;
    const { page, ...version } = versionOf(path), versions = pages.get(page);
    if (versions) versions.push(version);
    else pages.set(page, [version]);
  }
  const translations = new Map<string, string>();
  for (const versions of pages.values()) {
    if (versions.length < 2 || !versions.some((v) => SURE.test(v.language))) continue;
    const original = versions.find((v) => /^en/.test(v.language)) ?? versions.find((v) => !v.language) ?? versions[0];
    for (const v of versions) if (v.language !== original.language) translations.set(v.path, original.path);
  }
  found.set(map, translations);
  return translations;
}

/** The matches of a question, best first, with each document in one language: the one that has the most words of the question. */
export function inOneLanguage<T extends { file: RepoFile; words: string[] }>(map: RepoMap, matches: T[]): T[] {
  const translations = translationsIn(map);
  if (!translations.size) return matches;
  const pageOf = ({ file }: T) => translations.get(file.path) ?? file.path, best = new Map<string, T>();
  for (const match of matches) if (match.words.length > (best.get(pageOf(match))?.words.length ?? -1)) best.set(pageOf(match), match);
  return matches.filter((match) => best.get(pageOf(match)) === match);
}
