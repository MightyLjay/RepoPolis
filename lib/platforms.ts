// What Flutter writes for each kind of phone and computer when someone starts an app. Most people never open those files.
import type { RepoFile } from "./types.ts";

/** An icon, a startup picture, or the colours behind it, on Android and on Apple's systems. */
const LOOKS = "res\\/(?:drawable|mipmap|values)[\\w-]*\\/(?:launch_background|styles|ic_launcher\\w*)\\.(?:xml|png|webp)|Runner\\/Assets\\.xcassets\\/.+|Runner\\/Base\\.lproj\\/.+";
/** The files, each with its most lines in a new app. With more than that, someone added something of their own. */
const PUT_THERE: [RegExp, number][] = [
  [new RegExp(`^(?:android\\/app\\/src\\/\\w+\\/|ios\\/|macos\\/)(?:${LOOKS})$`), 60],
  [/^android\/app\/src\/(debug|profile)\/AndroidManifest\.xml$/, 10],
  [/^android\/app\/src\/main\/(kotlin|java)\/.+\/MainActivity\.(kt|java)$/, 8],
  [/^android\/(gradle\.properties|settings_aar\.gradle|gradle\/wrapper\/.+)$/, 15],
  [/^android\/(settings|build)\.gradle(\.kts)?$/, 35],
  [/^(ios|macos)\/(Flutter\/.+|Runner\.(xcodeproj|xcworkspace)\/.+|Runner\/Configs\/.+)$/, Infinity],
  [/^ios\/Runner\/(AppDelegate\.(swift|h|m)|SceneDelegate\.swift|Runner-Bridging-Header\.h|main\.m)$/, 20],
  [/^macos\/Runner\/(AppDelegate\.swift|MainFlutterWindow\.swift|\w+\.entitlements)$/, 16],
  [/^macos\/Runner\/Info\.plist$/, 32],
  [/^(windows|linux)\/(runner\/)?CMakeLists\.txt$/, 150],
  [/^(windows|linux)\/flutter\/.+$/, Infinity],
  [/^windows\/runner\/(main\.cpp|flutter_window\.(cpp|h)|utils\.(cpp|h)|resource\.h|Runner\.rc|runner\.exe\.manifest|resources\/app_icon\.ico)$/, 125],
  [/^windows\/runner\/win32_window\.(cpp|h)$/, 300],
  [/^linux\/(runner\/)?(main\.cc|my_application\.(cc|h))$/, 150],
  [/^web\/(manifest\.json|favicon\.png|icons\/Icon-[\w-]+\.png)$/, 35],
  [/^(android|ios|macos|windows|linux)\/\.gitignore$/, 40],
];

/** The files that are still as Flutter made them, by where they are and how long they are. */
export function fromFlutter(files: RepoFile[]): RepoFile[] {
  const apps = files.filter((f) => /(^|\/)pubspec\.yaml$/.test(f.path)).map((f) => f.path.slice(0, -"pubspec.yaml".length)).sort((a, b) => b.length - a.length);
  if (!apps.length) return [];
  return files.filter(({ path, lines }) => {
    const app = apps.find((folder) => path.startsWith(folder));
    return app !== undefined && PUT_THERE.some(([where, most]) => lines <= most && where.test(path.slice(app.length)));
  });
}

/** True for a file that is still as Flutter made it. */
export const isFromFlutter = (file: RepoFile) => !!file.made && file.starter === "Flutter";

const SYSTEMS: Record<string, string> = { android: "Android", ios: "an iPhone", macos: "a Mac", windows: "Windows", linux: "Linux" };
/** What those files are for. Their names don't say it, or only to someone who makes apps for that system. */
const JOBS: [RegExp, (on: string) => string][] = [
  [/\/(flutter_window|win32_window|my_application)\.\w+$|\/MainFlutterWindow\.swift$/, (on) => `The window of the app on ${on}.`],
  [/\/(main\.(cpp|cc|m)|(App|Scene)Delegate\.\w+|MainActivity\.\w+)$/, (on) => `Opens the app on ${on}.`],
  [/\/(Runner\.rc|resource\.h|runner\.exe\.manifest)$/, () => "Tells Windows about the app, such as its name and its icon."],
  [/\/(generated_plugin\w*|GeneratedPluginRegistrant)\.\w+$/, (on) => `Starts the outside packages that need something from ${on}.`],
  [/\/(launch_background\.xml|LaunchScreen\.storyboard|LaunchImage\.imageset\/Contents\.json)$/, (on) => `What ${on} shows while the app opens.`],
  [/\/(ic_launcher\w*\.xml|AppIcon\.appiconset\/Contents\.json)$/, (on) => `The icon of the app on ${on}.`],
  [/\/Main\.storyboard$|\/MainMenu\.xib$/, (on) => `The empty screen that Flutter draws the app on, on ${on}.`],
  [/\/values[\w-]*\/styles\.xml$/, () => "How the app looks on Android before Flutter has drawn anything."],
];
export function jobInFlutter(path: string): string | undefined {
  const on = SYSTEMS[/(?:^|\/)(android|ios|macos|windows|linux)\//.exec(path)?.[1] ?? ""];
  return on && JOBS.find(([where]) => where.test(path))?.[1](on);
}

/** Where a Flutter app is set up. Its own settings, when it has some, say more. */
const SET_UP: [RegExp, string][] = [
  [/(^|\/)pubspec\.yaml$/, "The app's version, outside packages, pictures and fonts are set here."],
  [/(^|\/)android\/app\/src\/main\/AndroidManifest\.xml$/, "The app's name on Android and what it may use are set here."],
  [/(^|\/)ios\/Runner\/Info\.plist$/, "The app's name on an iPhone and what it may use are set here."],
];
export const setsUpTheApp = (path: string) => SET_UP.find(([where]) => where.test(path))?.[1];

/** A question about one of those systems, or about what only they have, such as the icon of the app. */
export const ABOUT_PLATFORMS = /\b(android|i?os|iphones?|ipads?|apple|mac(os)?|windows?|linux|desktop|platforms?|native|xcode|gradle|cmake|kotlin|swift|flutter|icons?|splash|launch\w*)\b/i;
