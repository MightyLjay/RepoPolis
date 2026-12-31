// Finds the pages that no path names. In ASP.NET, "Index" in HomeController shows "Views/Home/Index.cshtml". In Ruby on
// Rails, "show" in users_controller.rb shows "users/show.html.erb". Everyone who makes such a site knows this rule.
import { closest, dirOf, nameOf } from "./paths.ts";
import type { CodeSymbol, SourceFile } from "./types.ts";

const RAZOR = /\.(cshtml|vbhtml|razor)$/i;
/** A page or a part of one in a Rails site: "_form.html.erb", "index.html.haml". */
const RAILS_PAGE = /(^|\/)app\/(views|components)\/.+\.(erb|haml|slim|jbuilder|builder)$/;
/** Before ".cshtml", the pages of a controller were ".aspx" files too. */
const OLD_VIEW = /(^|\/)Views\/.+\.(aspx|ascx)$/;
const WEB_FORM = /\.(aspx|ascx|master)$/i;
/** Whatever a page of ASP.NET keeps in files of its own: "Login.cshtml.cs" has its code, "Menu.razor.css" its style. */
const BESIDE = [".cs", ".vb", ".css", ".js"];

const CONTROLLER = /^(\w+)Controller\.cs$/i, RAILS_CONTROLLER = /(^|\/)app\/(?:controllers|mailers)\/(.+?)(_controller)?\.rb$/;

/** One file that another leads to. A `link` sends a visitor there. Otherwise the page is made with it. */
export interface Led {
  to: string;
  link: boolean;
}

/** The code between "<%" and "%>" in a page, and what a page of ASP.NET says about itself in the lines that start with "@". */
export function codeOnPage({ path, content }: SourceFile, gapsOf: (page: string) => string[]): { language: string; code: string } | undefined {
  if (/\.erb$/.test(path)) return { language: "ruby", code: gapsOf(content).filter((gap) => !gap.startsWith("#")).map((gap) => gap.replace(/^[=-]+/, "")).join("\n") };
  if (!RAZOR.test(path)) return undefined;
  const about = Array.from(content.matchAll(/^[ \t]*@(?:model|inject|inherits|implements)[ \t]+([^\r\n]{1,300})/gm), (m) => m[1]);
  const block = /^[ \t]*@(?:code|functions)\b/m.exec(content);
  return { language: "c_sharp", code: [...about, block ? content.slice(block.index) : ""].join("\n") };
}

export class PagesByName {
  /** "views/home/index" → every page whose path ends like that, in small letters. */
  private pages = new Map<string, string[]>();
  private paths: Set<string>;
  /** "/admin" → the page that says `@page "/admin"`. */
  private addresses = new Map<string, string>();
  private isUsed = false;
  /** What was found before, so that a file with the same name in it a thousand times is no more work. */
  private found = new Map<string, string | undefined>();

  constructor(sources: SourceFile[]) {
    this.paths = new Set(sources.map((s) => s.path));
    for (const { path, content } of sources) {
      const isPage = RAZOR.test(path) || RAILS_PAGE.test(path) || OLD_VIEW.test(path);
      if (!isPage && !CONTROLLER.test(nameOf(path)) && !RAILS_CONTROLLER.test(path) && !/ViewComponent\.cs$/.test(path)) continue;
      if (isPage) this.isUsed = true;
      const parts = withoutEndings(path).split("/");
      for (let i = 0; i < parts.length; i++) {
        const key = parts.slice(i).join("/");
        const same = this.pages.get(key);
        if (same) same.push(path);
        else this.pages.set(key, [path]);
      }
      if (RAZOR.test(path)) for (const [, address] of content.matchAll(/^\uFEFF?[ \t]*@page[ \t]+"([^"{\n]{1,200})"/gm)) this.addresses.set(plainAddress(address), path);
    }
  }

  /** The files that this one leads to by that rule. */
  usedBy({ path, content }: SourceFile, symbols: CodeSymbol[] = []): Led[] {
    const beside = RAZOR.test(path) || WEB_FORM.test(path) ? BESIDE.map((end) => path + end).filter((file) => this.paths.has(file)).map((to) => ({ to, link: false })) : [];
    if (!this.isUsed) return beside;
    const found = RAZOR.test(path) || OLD_VIEW.test(path) ? this.fromRazor(path, content) : path.endsWith(".cs") ? this.fromClass(path, content, symbols)
      : RAILS_PAGE.test(path) ? this.fromRailsPage(path, content) : path.endsWith(".rb") ? this.fromRails(path, content, symbols) : [];
    return [...beside, ...found.filter(({ to }) => to !== path)];
  }

  /** The page with one of these names that lies closest to a file. The first name that fits wins. */
  private find(names: string[], from: string, endings = /./): string | undefined {
    const key = [dirOf(from), endings.source, ...names].join("\n");
    if (this.found.has(key)) return this.found.get(key);
    let page: string | undefined;
    for (const name of names) {
      const all = this.pages.get(name.replace(/^[~/.]+/, "").toLowerCase())?.filter((path) => endings.test(path));
      if (!all?.length) continue;
      page = closest(all, from);
      break;
    }
    this.found.set(key, page);
    return page;
  }

  /** What `asp-page="/Cart/Index"`, "./Login" and `RedirectToPage("Done")` lead to. */
  private razorPage(name: string, from: string): string | undefined {
    const near = `${dirOf(from)}/${name.replace(/^\.\//, "")}`;
    return name.startsWith("/") ? this.find([`Pages${name}`, `Pages${name}/Index`], from) : this.find([near, `${near}/Index`], from);
  }

  private controller = (name: string, from: string) => this.find([`${name}Controller`], from);

  private fromRazor(path: string, content: string): Led[] {
    const led: Led[] = [], add = (to: string | undefined, link: boolean) => to && led.push({ to, link });
    const folder = dirOf(path), text = content.replace(/@\*[^]*?(?:\*@|$)/g, "");
    // A part is looked for next to the page, and then in "Shared".
    const part = (name: string) => this.find([...(/\//.test(name) ? [withoutEndings(name)] : []), `${folder}/${name}`, `Views/Shared/${name}`, `Pages/Shared/${name}`, `Shared/${name}`], path);
    if (/\.razor$/i.test(path)) {
      for (const [, name] of text.matchAll(/<([A-Z]\w{1,80})[\s/>]/g)) add(this.component(name, path), false);
      for (const [, name] of text.matchAll(/(?:@layout[ \t]+|\btypeof\()(\w{1,80})/g)) add(this.component(name, path), false);
    } else {
      for (const [, name] of text.matchAll(/\bLayout\s?=\s?"([^"\n]{1,200})"/g)) add(part(name), false);
      for (const [, name] of text.matchAll(/(?:<partial\s[^>]{0,200}?\bname="|\b(?:Render)?Partial(?:Async)?\(\s{0,20}")([^"\n]{1,200})"/g)) add(part(name), false);
      for (const [, one, other] of text.matchAll(/\bComponent\.InvokeAsync\(\s{0,20}(?:"(\w{1,80})"|typeof\((\w{1,80})\))/g)) add(this.find([`${(one ?? other).replace(/ViewComponent$/, "")}ViewComponent`, `Components/${one ?? other}/Default`], path), false);
      for (const [, name] of text.matchAll(/<vc:([\w-]{1,80})/g)) add(this.find([`${name.replaceAll("-", "")}ViewComponent`, `Components/${name.replaceAll("-", "")}/Default`], path), false);
    }
    for (const [, name] of text.matchAll(/\basp-page="([^"@\n]{1,200})"/g)) add(this.razorPage(name, path), true);
    for (const [, name] of text.matchAll(/\basp-controller="(\w{1,80})"/g)) add(this.controller(name, path), true);
    // Without a name it's the controller of this folder.
    if (Array.from(text.matchAll(/<\w[^<>]{0,2000}/g), ([tag]) => tag).some((tag) => tag.includes("asp-action=") && !tag.includes("asp-controller="))) add(this.controller(nameOf(folder), path), true);
    for (const [, name] of text.matchAll(/\b(?:ActionLink\(\s{0,20}"[^"\n]{0,200}",\s{0,20}"\w{1,80}"|(?:Url\.Action|BeginForm|RenderAction|Html\.Action)\(\s{0,20}"\w{1,80}"),\s{0,20}"(\w{1,80})"/g)) add(this.controller(name, path), true);
    for (const [, address] of text.matchAll(/(?:\bhref="|\bNavigateTo\(\s{0,20}")([\w./-]{1,200})["?#]/g)) add(this.addresses.get(plainAddress(address)), true);
    return led;
  }

  /** `<Spinner />` is the file "Spinner.razor". */
  private component = (name: string, from: string) => this.find([name], from, /\.razor$/i);

  private fromClass(path: string, content: string, symbols: CodeSymbol[]): Led[] {
    const led: Led[] = [], add = (to: string | undefined, link: boolean) => to && led.push({ to, link });
    const controller = CONTROLLER.exec(nameOf(path))?.[1];
    const component = /\bclass\s+(\w{1,80})\s*:\s*ViewComponent\b/.exec(content)?.[1]?.replace(/ViewComponent$/, "");
    if (controller || component) {
      const inMethod = methodsAt(content, symbols);
      for (const m of content.matchAll(/\b(?:Partial)?View\(\s{0,20}(?:viewName:\s?)?(?:nameof\((\w{1,80})\)|"([^"\n]{1,200})")?/g)) {
        const method = inMethod(m.index), name = m[1] ?? m[2] ?? (component ? "Default" : method);
        if (!name) continue;
        const names = [name, name.replace(/Async$/, "")].map(withoutEndings);
        add(this.find(component ? names.map((n) => `Components/${component}/${n}`) : names.flatMap((n) => (n.includes("/") ? [n] : [`Views/${controller}/${n}`, `Views/Shared/${n}`])), path), true);
      }
      for (const [, name] of content.matchAll(/\bRedirectToAction\(\s{0,20}(?:"\w{1,80}"|nameof\([\w.]{1,80}\)),\s{0,20}"(\w{1,80})"/g)) add(this.controller(name, path), true);
    }
    for (const [, name] of content.matchAll(/\b(?:RedirectToPage|Url\.Page)\(\s{0,20}"([^"\n]{1,200})"/g)) add(this.razorPage(name, path), true);
    return led;
  }

  private fromRails(path: string, content: string, symbols: CodeSymbol[]): Led[] {
    const name = RAILS_CONTROLLER.exec(path)?.[2];
    if (!name) return [];
    const led: Led[] = [], add = (to: string | undefined, link: boolean) => to && led.push({ to, link });
    for (const s of symbols) if (s.kind === "method" || s.kind === "function") add(this.find([`app/views/${name}/${s.name}`], path), true);
    for (const page of railsNames(content)) add(this.railsPage(page, `app/views/${name}`, path), true);
    for (const [, layout] of content.matchAll(/^[ \t]*layout[ \t(]{1,20}["':]([\w/]{1,100})/gm)) add(this.find([`app/views/layouts/${layout}`], path), false);
    add(this.find([`app/views/layouts/${name}`], path), false);
    return led;
  }

  private fromRailsPage(path: string, content: string): Led[] {
    const led: Led[] = [], folder = dirOf(path).replace(/^.*?(?=app\/(views|components)\/)/, "");
    content = content.replace(/<%#[^]*?(?:%>|$)/g, ""); // a note
    for (const page of railsNames(content)) {
      const to = this.railsPage(page, folder, path);
      if (to) led.push({ to, link: false });
    }
    // `render @comments` shows "comments/_comment" for each of them.
    for (const [, name] of content.matchAll(/\brender[ (]@([a-z]\w{1,60}?)s?\b/g)) {
      const one = name.replace(/ie$/, "y"), to = this.find([`app/views/${name}s/_${one}`], path);
      if (to) led.push({ to, link: false });
    }
    // `new_story_path` is an address of stories_controller.rb.
    for (const [, name] of content.matchAll(/\b(?:new_|edit_)?([a-z][a-z\d_]{1,60}?)_(?:path|url)\b/g)) {
      const to = this.find([name, `${name}s`, name.replace(/y$/, "ies"), `${name}es`].map((n) => `app/controllers/${n}_controller`), path);
      if (to) led.push({ to, link: true });
    }
    return led;
  }

  /** `render "form"` is a part with a "_" in front of its name, in the same folder. In a controller it's a whole page. */
  private railsPage(name: string, folder: string, from: string): string | undefined {
    const at = name.lastIndexOf("/"), dir = at < 0 ? folder : `app/views/${name.slice(0, at)}`, last = name.slice(at + 1);
    const names = [`${dir}/_${last}`, `${dir}/${last}`];
    return this.find(RAILS_PAGE.test(from) ? names : names.reverse(), from);
  }
}

/** "stories/form" in `render "stories/form"`, `render partial: "stories/form"`, `render :form` and `render action: "form"`. */
const railsNames = (content: string): string[] =>
  Array.from(content.matchAll(/\brender(?:_to_string)?[ \t(]{1,20}(?::?(?:partial|template|action)(?::|[ \t]?=>)[ \t]{0,20})?(?:"([\w/.-]{1,200})"|'([\w/.-]{1,200})'|:(\w{1,100})(?![\w:]| ?=>))/g), (m) => withoutEndings(m[1] ?? m[2] ?? m[3]));

/** "app/views/users/show.html.erb" → "app/views/users/show", in small letters. "~/Views/Home/Index.cshtml" too. */
function withoutEndings(path: string): string {
  const at = path.lastIndexOf("/") + 1, dot = path.indexOf(".", at + 1);
  return (dot < 0 ? path : path.slice(0, dot)).toLowerCase();
}

const plainAddress = (address: string) => address.replace(/^\/+|\/+$/g, "").toLowerCase();

/** The method around a place in the text. The places have to come in order. */
function methodsAt(content: string, symbols: CodeSymbol[]): (index: number) => string | undefined {
  const methods = symbols.filter((s) => s.kind === "method" || s.kind === "function");
  let at = 0, line = 1, next = 0;
  return (index) => {
    for (; at < index; at++) if (content.charCodeAt(at) === 10) line++;
    while (next < methods.length && methods[next].line <= line) next++;
    return methods[next - 1]?.name;
  };
}
