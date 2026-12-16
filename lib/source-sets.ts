// Java and Kotlin projects keep one package in several folders: src/main/java and src/test/java,
// or a folder per platform: src/commonMain/kotlin, src/jvmMain/kotlin, src/iosMain/kotlin.
// Files in them see each other without an import, and several can hold a version of the same file.
import { dirOf } from "./paths.ts";

interface SourceSet {
  /** The folder above "src". */
  module: string;
  /** "jvm" for jvmMain and jvmTest, "" for a plain main or test. */
  platform: string;
  isTest: boolean;
  /** The folder inside it, e.g. "com/acme/shop". */
  inside: string;
}

/** Each platform, then the wider ones it's built on. Everything is built on "common". */
const BUILT_ON: [RegExp, string[]][] = [
  [/^(ios|tvos|watchos|macos)/i, ["apple", "native"]],
  [/^apple$/i, ["native"]],
  [/^(linux|mingw|androidnative)/i, ["native"]],
  [/^wasm(js|wasi)$/i, ["wasm"]],
  // A plain project runs on Java or Android.
  [/^$/, ["jvm", "android"]],
  [/^android/i, ["jvm"]],
];
const PLATFORM = /^(common|jvm|android|js|wasm|native|apple|ios|tvos|watchos|macos|linux|mingw)/i;

export function sourceSetOf(path: string): SourceSet | undefined {
  const m = /^(?:(.*)\/)?src\/(\w+)\/(?:kotlin|java|scala)(?:\/(.*))?$/.exec(dirOf(path));
  if (!m) return undefined;
  const [, module = "", set, inside = ""] = m;
  const isTest = /test/i.test(set);
  return { module, platform: set.replace(/^(main|test|androidTest)$|(Main|Test|UnitTest|InstrumentedTest|Debug|Release)$/, (_, plain) => (plain === "androidTest" ? "android" : "")), isTest, inside };
}

/** How well a file fits, as seen from another one: 0 for the same platform, higher for wider ones, 9 for one it can't use. */
export function platformFit(from: SourceSet | undefined, to: SourceSet | undefined): number {
  if (!from || !to) return 5;
  if (to.isTest && !from.isTest) return 9; // the app never uses its tests
  const a = from.platform.toLowerCase();
  const b = to.platform.toLowerCase();
  if (a === b) return 0;
  const wider = BUILT_ON.find(([pattern]) => pattern.test(a))?.[1].indexOf(b) ?? -1;
  if (wider !== -1) return 1 + wider;
  if (b === "common") return 3;
  if (b === "") return 4;
  // A name of the project's own, like "unixMain", may or may not fit. Two known platforms never do.
  return a === "common" || (PLATFORM.test(a) && PLATFORM.test(b)) ? 9 : 5;
}
