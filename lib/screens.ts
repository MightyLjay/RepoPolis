// What people see of a file when they use the program: a window, a screen, a part of one, or something in a game.
// The class in the file says so itself, by the class that it's built on: "class AddBook extends JFrame".
import { codeOnly } from "./symbols.ts";
import type { RepoFile } from "./types.ts";
import { nameOfFile } from "./words.ts";

type OnScreen = NonNullable<RepoFile["onScreen"]>;

/** The name of a class, and what it's built on. Without the second part when it isn't built on anything. */
const CLASSES: Record<string, RegExp> = {
  java: /^[ \t]*(?:(?:public|final|abstract|private|protected|static)[ \t]+){0,4}class[ \t]+(\w{1,100})(?:<[^>\n]{0,100}>)?(?:\s{1,200}extends\s{1,200}([\w.]{1,100}))?/gm,
  kotlin: /^[ \t]*(?:(?:open|internal|private|public|abstract|final)[ \t]+){0,4}class[ \t]+(\w{1,100})(?:[^\n{]{0,200}?:[ \t]{0,20}([\w.]{1,100})\()?/gm,
  c_sharp: /^[ \t]*(?:(?:public|internal|sealed|abstract|partial|private|protected)[ \t]+){0,5}class[ \t]+(\w{1,100})(?:<[^>\n]{0,100}>)?(?:\s{0,200}:\s{0,200}([\w.]{1,100}))?/gm,
  swift: /^[ \t]*(?:(?:public|final|open|private|fileprivate|internal|@\w{1,40})[ \t]+){0,5}(?:class|struct)[ \t]+(\w{1,100})(?:[ \t]{0,20}:[ \t]{0,20}([\w., \t]{1,200}))?/gm,
  python: /^[ \t]*class[ \t]+(\w{1,100})[ \t]*(?:\(([^()\n]{0,200})\))?[ \t]*:/gm,
  // The whole file is the class: "extends Node2D", with or without "class_name Player" in front.
  gdscript: /^(?:class_name[ \t]{1,9}(\w{1,100})[^\S\n]{1,9})?extends[ \t]{1,9}(["']?\w{1,100})/gm,
  dart: /^[ \t]*(?:abstract[ \t]+)?class[ \t]+(\w{1,100})(?:<[^>\n]{0,100}>)?(?:\s{1,200}extends\s{1,200}(\w{1,100}))?/gm,
};
/**
 * The classes of well-known tools for windows, phones and games. A project can put its own "BaseActivity" in between.
 * A "FlutterActivity" shows nothing itself: it only opens on Android what is written in Dart.
 */
const KINDS: Record<string, [OnScreen, RegExp][]> = {
  java: [["window", /^(J(Frame|Dialog|InternalFrame|Window)|Base(Frame|Window|Dialog))$/], ["screen", /^(?!Flutter|React)\w*Activity$/], ["part", /^(J(Panel|Component|LayeredPane)|Base(Panel|Fragment)|(Dialog|BottomSheetDialog|ListV?|PreferenceV?|MapV?)?Fragment(Compat)?)$/]],
  kotlin: [["screen", /^(?!Flutter|React)\w*Activity$/], ["part", /^(\w*Fragment(Compat)?|J(Panel|Component))$/], ["window", /^J(Frame|Dialog)$/]],
  c_sharp: [["window", /^((Metro|Xtra|Krypton|Base)?Form|(Metro|Base)?Window)$/], ["screen", /^(Content|Tabbed|Flyout|Shell)?Page$/], ["part", /^(UserControl|ContentView|XtraUserControl)$/], ["game", /^(Mono|Network)Behaviour$/]],
  swift: [["screen", /^(UI|NS)\w*ViewController$/], ["part", /^(View|(UI|NS)(View|Control|TableViewCell|CollectionViewCell|StackView))$/]],
  python: [["window", /^(C?Tk|(CTk)?Toplevel|QMainWindow|QDialog)$/], ["part", /^(Q(Widget|Frame)|(CTk)?(Label)?Frame)$/]],
  // Godot has hundreds of classes. Those for buttons and texts are a few, and nearly all others stand for something in the game.
  gdscript: [
    ["part", /^(Control|CanvasLayer|Panel|Label|RichTextLabel|(Line|Text|Code)Edit|SpinBox|ItemList|Tree|Tabs|TabBar|Range|(Color|Reference|Texture|NinePatch|Video)Rect|Window|GraphEdit|GraphNode|\w*(Button|Container|Dialog|Popup|Menu|Slider|ScrollBar|ProgressBar))$/],
    ["game", /^(?!(Resource|Reference|RefCounted|Object|MainLoop|SceneTree|Script\w*|Gut\w*|GdUnit\w*|\w*(Editor|Plugin|Importer|Exporter|Saver|Loader|Test|TestSuite|Resource|Data|Config|Settings))$)\w+/],
  ],
  dart: [["part", /^(State(less|ful)|(Hook)?Consumer(Stateful)?|Hook)Widget$/]],
};
/** These make a window without a class of their own for it. */
const MAKES_A_WINDOW: Record<string, RegExp> = {
  java: /\bnew[ \t]+(?:javax\.swing\.)?JFrame\(/,
  python: /(?:=[ \t]*|\b(?:tk|tkinter|ctk|customtkinter)\.)C?Tk\(|\bQApplication\(/,
};
const COMPOSABLE = /^[ \t]*@Composable\b/m;
/** The names of the classes above. A file without any of them doesn't need a closer look. */
const WORTH_A_LOOK = /\b(\w*(Frame|Dialog|Window|Activity|Panel|JComponent|Pane|Fragment|FragmentCompat|Form|Page|UserControl|ContentView|Behaviour|ViewController|View|Cell|Control|C?Tk|Toplevel|Widget)|Application|QApplication|Composable)\b/;

const plain = (name: string) => name.toLowerCase().replaceAll("_", "");

/** What a class is on the screen when it's built on this one. */
export const kindOfClass = (language: string, parent: string) => KINDS[language]?.find(([, names]) => names.test(parent.split(".").pop()!))?.[0];

/** What the class with the file's own name is, or else the first class in the file that is something to see. */
export function onScreen(path: string, language: string, content: string): OnScreen | undefined {
  const kinds = KINDS[language];
  if (!kinds || (language !== "gdscript" && !WORTH_A_LOOK.test(content))) return undefined;
  if (language === "gdscript") {
    const parent = [...content.matchAll(CLASSES.gdscript)][0]?.[2] ?? "";
    return /^["']/.test(parent) ? "game" : kinds.find(([, names]) => names.test(parent))?.[0]; // built on another script: extends "res://Enemy.gd"
  }
  const code = codeOnly(language, content), base = nameOfFile(path).replace(/\..*$/, "");
  const kindOf = (parents = ""): OnScreen | undefined => {
    for (const parent of parents.split(",")) {
      const name = parent.trim().split(".").pop()!;
      const kind = kinds.find(([, names]) => names.test(name))?.[0];
      if (kind) return kind;
      if (language === "java" && ((name === "Application" && /\bjavafx\./.test(content)) || (/^(Frame|Dialog)$/.test(name) && /\bjava\.awt\b/.test(content)))) return "window";
      if (language === "java" && name === "Panel" && /\bjava\.awt\b/.test(content)) return "part";
    }
    return undefined;
  };
  const classes = [...code.matchAll(CLASSES[language])].map(([, name, parents]) => ({ name, kind: kindOf(parents) }));
  const itself = classes.find(({ name }) => plain(name) === plain(base));
  const kind = itself ? itself.kind : classes.find((c) => c.kind === "window")?.kind ?? classes.find((c) => c.kind)?.kind;
  if (kind !== "window" && (!kind || language === "python") && MAKES_A_WINDOW[language]?.test(code)) return "window";
  if (!kind && language === "kotlin" && COMPOSABLE.test(code) && !/^(theme|color|type|shape)s?$/i.test(base)) return /(screen|page)$/i.test(base) ? "screen" : "part";
  // Flutter and SwiftUI build a whole screen from the same kind of class as a button. Only its name tells.
  return kind === "part" && /^(dart|swift)$/.test(language) && (/(screen|page)$/i.test(base) || (language === "dart" && /\bScaffold\(/.test(code))) ? "screen" : kind;
}
