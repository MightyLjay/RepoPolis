// Finds what a PHP site loads by its name. With CodeIgniter, `$this->load->model("room_model")` is the file
// "application/models/room_model.php", and "rooms/add" is an address that "controllers/rooms.php" answers. Many people
// who write such a site without a toolkit keep to the same rules.
import type { Led } from "./pages-by-name.ts";
import type { SourceFile } from "./types.ts";
import { withoutComments } from "./urls.ts";

/** "application/models/shop/Order_model.php": the site before it, the kind of file, and its name. */
const PART_OF_A_SITE = /(?:^|\/)(?:application|app)\/(?:modules\/([\w-]+)\/)?(models?|libraries|helpers|controllers?|core|views?|config)\/(.+)\.php$/i;
const LOADS = /->load->(model|library|helper)\(\s{0,20}([^;]{0,400})/g;
const LOADED_FOR_ALL = /\$autoload\[["'](model|libraries|helper)["']\]\s{0,20}=([^;]{0,600})/g;
const KIND: Record<string, string> = { model: "model", library: "libraries", libraries: "libraries", helper: "helpers" };
/** `$route["login"] = "user/index"` in one version of CodeIgniter, and `$routes->get("login", "User::index")` in the next. */
const ROUTES = [/\$route\[["']([^"'\n]{1,200})["']\](?:\[["']\w{1,10}["']\])?\s{0,20}=\s{0,20}["']([\w/\\-]{1,200})/g, /\$routes->\w{1,20}\(\s{0,20}["']([^"'\n]{1,200})["']\s{0,20},\s{0,20}["']\\?([\w/\\-]{1,200})/g];
/** An address of the site itself: `redirect("login")`, `site_url("rooms/add")`, `<?= base_url() ?>rooms` and `BASEURL . "/rooms"`. */
const ADDRESSES = [
  /(?:\b(?:redirect|site_url|base_url|form_open(?:_multipart)?|anchor)|->to)\(\s{0,20}["']([\w./-]{1,200})/g,
  /\b(?:site_url|base_url)\(\)\s{0,5}(?:;?\s{0,5}\?>|\.\s{0,5}["'])\/?([\w./-]{1,200})/g,
  /\b(?:base_?url|url_?root|site_?url|app_?url)\s{0,5}(?:;?\s{0,5}\?>|\.\s{0,5}["'])\/?([\w./-]{1,200})/gi,
];
/** A page that is put in a variable first: `$data["content"] = "rooms/list"`. */
const PAGE_FOR_LATER = [/=>?\s{0,5}["']([\w-]{1,60}(?:\/[\w-]{1,60}){1,5})(?:\.php)?["']/g, /(?:page|view|content|template|body)\w{0,20}["']?\]?\s{0,5}=>?\s{0,5}["']([\w-]{1,60})(?:\.php)?["']/g];

export class LoadedByName {
  /** "site|model/room_model" → the file, in small letters. */
  private files = new Map<string, string>();
  /** "site|class" → the file that has the class. */
  private classes = new Map<string, string>();
  /** "site|address" → "controller/method". */
  private routes = new Map<string, string>();

  constructor(sources: SourceFile[]) {
    const parts = sources.flatMap((source) => {
      const part = partOf(source.path);
      return part ? [{ ...part, source }] : [];
    });
    // Without a controller, "app/models" is just a folder.
    const sites = new Set(parts.filter((p) => p.kind === "controller").map((p) => p.site));
    for (const { site, module, kind, name, source } of parts) {
      if (!sites.has(site)) continue;
      const names = module ? [`${module}/${name}`, name, ...(module === name ? [name] : [])] : [name];
      for (const one of names) offer(this.files, `${site}|${kind}/${one}`, source.path);
      if (kind !== "view" && kind !== "config") for (const [, one] of source.content.matchAll(/^[ \t]*(?:abstract[ \t]+|final[ \t]+)?class[ \t]+(\w{1,80})/gm)) offer(this.classes, `${site}|${one.toLowerCase()}`, source.path);
      if (kind === "config" && name === "routes") this.learnRoutes(site, withoutNotes(source.content));
    }
  }

  private learnRoutes(site: string, content: string) {
    for (const [, address, target] of ROUTES.flatMap((one) => [...content.matchAll(one)])) {
      // "rooms/(:num)" starts with "rooms".
      const start = plain(address.split("(")[0]);
      if (start) offer(this.routes, `${site}|${start}`, plain(target));
    }
  }

  /** The files that this one loads, and the ones it sends a visitor to. */
  usedBy({ path, content }: SourceFile): Led[] {
    const part = this.files.size ? partOf(path) : undefined;
    if (!part) return [];
    const { site, kind } = part, text = withoutNotes(content), led = new Map<string, Led>();
    const add = (to: string | undefined, link: boolean) => to && to !== path && !led.has(to) && led.set(to, { to, link });
    const load = (kind: string, name: string) => {
      const file = name.toLowerCase().replace(/\.php$/, "") + (kind === "helpers" && !/_helper$/i.test(name) ? "_helper" : "");
      // "MY_" is how a site changes a part of CodeIgniter.
      add(this.files.get(`${site}|${kind}/${file}`) ?? this.files.get(`${site}|${kind}/my_${file}`), false);
    };
    for (const [, kind, names] of text.matchAll(LOADS)) for (const name of quoted(names)) load(KIND[kind], name);
    for (const [, name] of text.matchAll(/\$this->model\(\s{0,20}["']([\w/]{1,100})["']/g)) load("model", name);
    if (kind === "config") for (const [, kind, names] of text.matchAll(LOADED_FOR_ALL)) for (const [, name] of names.matchAll(/["']([\w/]{1,100})["']/g)) load(KIND[kind], name);
    for (const [, name] of text.matchAll(/\bclass\s{1,20}\w{1,80}\s{1,20}extends\s{1,20}(\w{1,80})/g)) add(this.classes.get(`${site}|${name.toLowerCase()}`), false);
    if (kind === "config") for (const [, , target] of ROUTES.flatMap((one) => [...text.matchAll(one)])) add(this.controller(site, plain(target)), true);
    if (kind !== "view" && kind !== "config") for (const [, name] of PAGE_FOR_LATER.flatMap((one) => [...text.matchAll(one)])) add(this.files.get(`${site}|view/${name.toLowerCase()}`), true);
    for (const [, address] of ADDRESSES.flatMap((one) => [...text.matchAll(one)])) add(this.answers(site, plain(address)), true);
    return [...led.values()];
  }

  /** The controller behind an address. "rooms/edit/5" is the method "edit" of "rooms", unless the site's own list says otherwise. */
  private answers(site: string, address: string): string | undefined {
    const parts = address.split("/").slice(0, 6);
    for (let n = parts.length; n; n--) {
      const start = parts.slice(0, n).join("/"), target = this.routes.get(`${site}|${start}`);
      const found = target !== undefined ? this.controller(site, target) : this.files.get(`${site}|controller/${start}`);
      if (found) return found;
    }
    return undefined;
  }

  /** "admin/rooms/list" is the method "list" in "controllers/admin/rooms.php". */
  private controller(site: string, target: string): string | undefined {
    const parts = target.split("/").slice(0, 6);
    for (let n = parts.length; n; n--) {
      const name = parts.slice(0, n).join("/");
      const found = this.files.get(`${site}|controller/${name}`) ?? this.files.get(`${site}|controller/${name}controller`);
      if (found) return found;
    }
    return undefined;
  }
}

/** The first one to offer a name keeps it. */
const offer = (names: Map<string, string>, name: string, value: string) => void (names.has(name) || names.set(name, value));

function partOf(path: string) {
  const found = PART_OF_A_SITE.exec(path);
  if (!found) return undefined;
  const [, module, kind, name] = found;
  return { site: path.slice(0, found.index), module: module?.toLowerCase(), kind: kind.toLowerCase().replace(/^(model|view|controller)s$/, "$1"), name: name.toLowerCase() };
}

/** The names in `"a"`, `"a", "nickname"` and `array("a", "b")`. */
const quoted = (names: string): string[] => {
  const all = /^(?:array\s?\(|\[)([^)\]]{0,400})/.exec(names)?.[1];
  return all !== undefined ? Array.from(all.matchAll(/["']([\w/]{1,100})["']/g), (m) => m[1]) : (/^["']([\w/]{1,100})["']/.exec(names)?.slice(1) ?? []);
};

const plain = (address: string) => address.replace(/[?#].*/, "").replace(/::.*/, "").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").toLowerCase();

/** CodeIgniter's own files are full of examples in comments. */
const withoutNotes = (content: string) => withoutComments(content).replace(/\/\*[^]*?(?:\*\/|$)/g, " ").replace(/^[ \t]*(?:\/\/|#).*$/gm, " ");
