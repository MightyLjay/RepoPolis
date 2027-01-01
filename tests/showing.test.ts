// "How are pages shown?" leads to the pages, windows and screens that people see, and to what goes around them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch, suggestQuestions } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { showingOf } from "../lib/showing.ts";
import { mapOf, quickest } from "./helpers.ts";

const asks = "How are pages shown?";
const page = (title: string) => `<html><body><h1>${title}</h1></body></html>\n`;
const java = (name: string) => `package shop;\npublic class ${name} {\n  int getPage() { return 1; }\n  int getPageSize() { return 20; }\n}\n`;

const shop = {
  "src/main/java/shop/Pager.java": java("Pager"),
  "src/main/java/shop/PagedResponse.java": java("PagedResponse"),
  "src/main/java/shop/PageResult.java": java("PageResult"),
  "src/main/resources/templates/home.html": page("Shop"),
  "src/main/resources/templates/cart.html": page("Your cart"),
  "src/main/resources/templates/fragments/footer.html": "<footer>Shop</footer>\n",
  "src/main/resources/templates/error.html": page("Something went wrong"),
};

test("a question about pages leads to the pages, and not to page 2 of a long list", async () => {
  const { stops, text } = answerBySearch(await mapOf(shop), asks);
  const names = stops.map((s) => s.path.split("/").pop());
  assert.deepEqual(names.filter((name) => name!.endsWith(".java")), []);
  assert.ok(names.includes("home.html") && names.includes("cart.html"), names.join());
  assert.match(stops.find((s) => s.path.endsWith("home.html"))!.caption, /^It's a page\. /);
  assert.match(stops.find((s) => s.path.endsWith("footer.html"))!.caption, /^It's a part of a page\. /);
  assert.match(text, /^\d files here have to do with what people see\. /);
});

test("a project that only counts the pages of a list doesn't get the question", async () => {
  const lists = { "src/Pager.java": java("Pager"), "src/PagedResponse.java": java("PagedResponse"), "src/PageResult.java": java("PageResult"), "src/Shop.java": "class Shop { void sell() {} }\n" };
  assert.ok(!suggestQuestions(await mapOf(lists)).includes(asks));
});

test("layouts, the pages of an app and the windows of a program count too", async () => {
  const app = await mapOf({
    "src/pages/HomePage.js": 'import Layout from "../components/Layout/Layout";\nexport const HomePage = () => Layout;\n',
    "src/pages/About.js": 'import Layout from "../components/Layout/Layout";\nexport const About = () => Layout;\n',
    "src/components/Layout/Layout.js": "const Layout = () => null;\nexport default Layout;\n",
    "src/hooks/usePagination.js": "export const usePagination = () => 1;\n",
  });
  const { stops } = answerBySearch(app, asks);
  assert.deepEqual(stops.map((s) => s.path.split("/").pop()).sort(), ["About.js", "HomePage.js", "Layout.js"]);
  assert.match(stops.find((s) => s.path.endsWith("Layout.js"))!.caption, /^It goes around other pages\. /);

  const program = await mapOf({
    "ViewMarks.java": "import javax.swing.JFrame;\npublic class ViewMarks extends JFrame { void show() {} }\n",
    "Dashboard.java": "import javax.swing.JFrame;\npublic class Dashboard extends JFrame { void open() {} }\n",
  });
  const windows = answerBySearch(program, asks).stops;
  assert.deepEqual(windows.map((s) => s.path).sort(), ["Dashboard.java", "ViewMarks.java"]);
  assert.match(windows[0].caption, /^It's a window of the app\. /);
});

test("a question that names its page still finds that one first", async () => {
  const map = await mapOf({ ...shop, "src/main/java/shop/CartController.java": "package shop;\npublic class CartController { String cart() { return \"cart\"; } }\n" });
  assert.match(answerBySearch(map, "Where is the cart page?").stops.map((s) => s.path).join(), /cart\.html/);
});

test("telling pages apart stays quick with strange names", async () => {
  const [file] = (await mapOf(shop)).files;
  // No project has more than 30 folders inside each other on the map.
  const names = [`${"page".repeat(20_000)}.js`, `${"views/".repeat(30)}${"x".repeat(50_000)}.js`, `${"Layout".repeat(15_000)}.tsx`, "page_".repeat(18_000), `${"A".repeat(50_000)}.js`, `base_${"a".repeat(50_000)}`];
  assert.ok(quickest(400, () => () => names.map((path) => showingOf({ ...file, path }))) < 400);
});

const names = async (project: Record<string, string>) => answerBySearch(await mapOf(project), asks).stops.map((s) => s.path);
const draw = (name: string, more = "") => `${more}export default function ${name}() { return <main>page page page</main>; }\n`;

test("the home page comes first, then the frame around every page, and pages to log in come later", async () => {
  const next = await names({
    "app/(auth)/login/page.tsx": draw("Page"),
    "app/(auth)/layout.tsx": draw("Layout"),
    "app/(shop)/products/[id]/page.tsx": draw("Page"),
    "app/(shop)/page.tsx": "export default function Home() { return <main />; }\n",
    "app/layout.tsx": draw("Layout"),
  });
  assert.deepEqual(next.slice(0, 2), ["app/(shop)/page.tsx", "app/layout.tsx"]);
  assert.ok(next.indexOf("app/(shop)/products/[id]/page.tsx") < next.indexOf("app/(auth)/login/page.tsx"), next.join());

  const php = await names({
    "shop/access-denied.php": "<html><body><h1>Access denied</h1></body></html>\n",
    "shop/register.php": '<html><body><form method="post"><input name="page"></form></body></html>\n',
    "shop/admin/index.php": "<html><body><h1>Admin page</h1></body></html>\n",
    "shop/index.php": "<html><body><h1>Shop</h1></body></html>\n",
  });
  assert.equal(php[0], "shop/index.php");
});

test("the almost empty index.html of an app isn't its home page", async () => {
  const react = await names({
    "public/index.html": '<html><body><div id="root"></div></body></html>\n',
    "src/pages/AboutPage.jsx": draw("AboutPage"),
    "src/pages/HomePage.jsx": draw("HomePage"),
  });
  assert.equal(react[0], "src/pages/HomePage.jsx");
  assert.equal(react.at(-1), "public/index.html");
  // Without other pages it's the page that people see.
  assert.equal((await names({ "public/index.html": page("Shop"), "public/contact.html": page("Contact") }))[0], "public/index.html");
});

test("a page with only text in it is a page of a Remix site too", async () => {
  const site = await mapOf({
    "app/root.tsx": draw("App", 'import { Outlet } from "react-router";\nexport const outlet = Outlet;\n'),
    "app/routes/_marketing/index.tsx": "export default function Index() { return <main />; }\n",
    "app/routes/_marketing/about.tsx": "export default function AboutRoute() { return <p>About</p>; }\n",
    "app/routes/settings/profile/photo.tsx": draw("Photo", 'import { Form } from "react-router";\nexport const form = Form;\n'),
    "app/routes/$.tsx": draw("NotFound", 'import { Link } from "react-router";\nexport const link = Link;\n'),
  });
  const stops = answerBySearch(site, asks).stops.map((s) => s.path);
  assert.deepEqual(stops.slice(0, 3), ["app/routes/_marketing/index.tsx", "app/root.tsx", "app/routes/_marketing/about.tsx"]);
  assert.equal(stops.at(-1), "app/routes/$.tsx");
  const says = purposesOf(site);
  assert.equal(says.get("app/routes/_marketing/index.tsx")!.text, "The home page.");
  assert.equal(says.get("app/routes/_marketing/about.tsx")!.text, "The page at /about.");
});

test("a program without pages doesn't get the question, and a file that keeps visitors out isn't a page", async () => {
  const terminal = { "src/pager.rs": "pub fn open_page() {}\npub fn next_page() {}\n", "src/screen.rs": "pub fn clear_screen() {}\npub fn page_up() {}\n", "src/template.rs": "pub fn fill_template() {}\n" };
  assert.ok(!suggestQuestions(await mapOf(terminal)).includes(asks));
  const map = await mapOf({ "user/pages/index.html": "<html><head><title>This page hides the content of the folder</title></head></html>\n", "admin/tools.php": "<html><body>Tools</body></html>\n" });
  assert.equal(showingOf(map.files.find((f) => f.path === "user/pages/index.html")!), undefined);
});

test("with a big server beside them, pages still come before files that only have such a word in their name", async () => {
  const pages = ["Home", "About", "Centers", "Help", "Hotlines", "MyInfo", "Privacy", "Safe", "Setup", "Status", "Terms", "Visit"];
  const draws = (name: string) => `export function ${name}() {\n  return <main><h1>${name}</h1></main>;\n}\n`;
  const app = {
    ...Object.fromEntries(pages.map((name) => [`apps/web/src/pages/${name}.tsx`, draws(name)])),
    "apps/web/src/App.tsx": `${pages.map((name) => `import { ${name} } from "./pages/${name}";`).join("\n")}\nexport function App() {\n  return <>${pages.map((name) => `<${name} />`).join("")}</>;\n}\n`,
    "apps/web/src/components/layout.tsx": "export const PageLayout = (props) => <main>{props.children}</main>;\n",
    "apps/web/src/staff/listView.ts": "export interface ListView { open: boolean }\nexport function changeListView() {}\nexport function forgetListView() {}\n",
    "apps/web/src/staff/screenName.ts": "export function screenName() {}\nexport function screenTitle() {}\n",
    "apps/web/src/components/ScreenCrash.tsx": `import { Home } from "../pages/Home";\nexport class ScreenCrash {\n  screen() {\n    return <Home />;\n  }\n}\n`,
    ...Object.fromEntries(Array.from({ length: 180 }, (_, i) => [`apps/api/src/job${i}.ts`, `export function job${i}() {}\n`])),
  };
  const stops = answerBySearch(await mapOf(app), asks).stops.map((s) => s.path);
  assert.equal(stops.length, 6);
  assert.ok(stops.includes("apps/web/src/pages/Home.tsx"), stops.join());
  assert.deepEqual(stops.filter((path) => !path.startsWith("apps/web/src/pages/")), ["apps/web/src/components/layout.tsx"]); // the frame around the pages
});

test("a tool with a few pages beside much other code keeps its own files with such a name", async () => {
  const tool = {
    "site/home.html": page("The tool"), "site/start.html": page("Start"), "site/thanks.html": page("Thanks"),
    "src/readPage.ts": "export function readPage() {}\nexport function pageOf() {}\n",
    ...Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`src/step${i}.ts`, `export function step${i}() {}\n`])),
  };
  assert.ok(answerBySearch(await mapOf(tool), asks).stops.some((s) => s.path === "src/readPage.ts"));
});

test("a template that makes a settings file, or an email, isn't called a page", async () => {
  const text = "Name: <%= name %>\n", map = await mapOf({
    "turbo/templates/package.json.hbs": "{ \"name\": \"{{ name }}\" }\n", "lib/theme/theme.gemspec.erb": text, "lib/theme/_config.yml.erb": text, "create/.gitignore.tpl": "dist\n",
    "app/views/user_mailer/welcome.html.erb": "<p>Hello <%= name %></p>\n", "app/views/users/profile.html.erb": "<p><%= name %></p>\n", "site/home.page.ejs": "<p>Hi</p>\n",
  });
  const says = purposesOf(map), of = (path: string) => says.get(path)!.text, shows = (path: string) => !!showingOf(map.files.find((f) => f.path === path)!);
  assert.equal(of("turbo/templates/package.json.hbs"), "A template for package.json. A program fills it in.");
  assert.equal(of("lib/theme/theme.gemspec.erb"), "A template for theme.gemspec. A program fills it in.");
  assert.equal(of("lib/theme/_config.yml.erb"), "A template for _config.yml. A program fills it in.");
  assert.equal(of("create/.gitignore.tpl"), "A template for .gitignore. A program fills it in.");
  assert.equal(of("app/views/user_mailer/welcome.html.erb"), "An email that gets sent: welcome.");
  assert.match(of("app/views/users/profile.html.erb"), /^A template for a page: /);
  assert.deepEqual(["lib/theme/theme.gemspec.erb", "turbo/templates/package.json.hbs", "app/views/user_mailer/welcome.html.erb"].filter(shows), []);
  assert.ok(shows("app/views/users/profile.html.erb") && shows("site/home.page.ejs"));
});
