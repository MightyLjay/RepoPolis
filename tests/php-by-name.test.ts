import assert from "node:assert/strict";
import { test } from "node:test";
import { planCity } from "../lib/city/layout.ts";
import { districtSigns } from "../lib/city/signs.ts";
import { answerBySearch, highlightsTour } from "../lib/local-answer.ts";
import { LoadedByName } from "../lib/php-by-name.ts";
import { purposesOf } from "../lib/purpose.ts";
import { mapOf, quickest, roadsFrom } from "./helpers.ts";

const PHP = "<?php\ndefined('BASEPATH') OR exit('No direct script access allowed');\n\n";
const controller = (name: string, body: string, parent = "CI_Controller") => `${PHP}class ${name} extends ${parent} {\n${body}\n}\n`;
const method = (name: string, body: string) => `  public function ${name}() {\n    ${body}\n  }\n`;

/** A small hotel made with CodeIgniter 3, with a copy of the toolkit in "system" as most of them have. */
const HOTEL = {
  "README.md": "# Hotel\n\nBook a room.\n",
  "index.php": "<?php\n/*\n * You can load different configurations depending on your\n * current environment.\n */\ndefine('ENVIRONMENT', 'development');\nrequire_once BASEPATH.'core/CodeIgniter.php';\n",
  "system/core/CodeIgniter.php": "<?php\nclass CI_Start {\n}\n",
  "system/core/Common.php": `<?php\n${"// long\n".repeat(400)}function load_class() {}\n`,
  "system/database/DB.php": "<?php\nfunction DB() {}\n",
  "system/helpers/url_helper.php": "<?php\nfunction redirect() {}\n",
  "system/libraries/Email.php": "<?php\nclass CI_Email {}\n",
  "application/.htaccess": "Deny from all\n",
  "application/index.html": "<html><head><title>403 Forbidden</title></head><body><p>Directory access is forbidden.</p></body></html>\n",
  "application/config/autoload.php": `${PHP}/*\n|  $autoload['model'] = array('room_model');\n*/\n$autoload['libraries'] = array('database', 'cart');\n$autoload['helper'] = array('url', 'money');\n$autoload['model'] = array();\n`,
  "application/config/routes.php": `${PHP}/*\n|  $route['default_controller'] = 'welcome';\n*/\n$route['default_controller'] = 'home';\n$route['login'] = 'user/index';\n$route['rooms/(:num)'] = 'admin/rooms/show/$1';\n`,
  "application/config/config.php": `${PHP}${"/*\n| A long explanation\n*/\n".repeat(200)}$config['base_url'] = '';\n`,
  "application/core/MY_Controller.php": controller("MY_Controller", method("__construct", "parent::__construct();")),
  "application/controllers/welcome.php": controller("Welcome", method("index", "$this->load->view('welcome_message');")),
  "application/controllers/home.php": controller("Home", method("index", "$this->load->view('home');")),
  "application/controllers/user.php": controller("User", `${method("index", "$this->load->model('user_model');\n    // $this->load->model('room_model');\n    $data['main_content'] = 'user/login';\n    $this->load->view('includes/template', $data);")}${method("logout", "redirect('login');")}`),
  "application/controllers/admin/rooms.php": controller("Rooms", `${method("index", "$this->load->model(array('room_model', 'user_model'));\n    $this->load->library('cart', 'basket');\n    $this->load->helper(\"money\");\n    $this->load->view('rooms/list');")}${method("add", "redirect('login');")}`, "MY_Controller"),
  "application/models/room_model.php": controller("Room_model", method("all", "return array();"), "CI_Model"),
  "application/models/user_model.php": controller("User_model", method("check", "return true;"), "CI_Model"),
  "application/libraries/Cart.php": `${PHP}class Cart {\n  public function total() { return 0; }\n}\n`,
  "application/helpers/money_helper.php": `${PHP}function money($n) { return $n; }\n`,
  "application/views/home.php": "<h1>Welcome</h1>\n<a href=\"<?php echo base_url(); ?>rooms/7\">A room</a>\n<a href=\"<?php echo site_url('login'); ?>\">Log in</a>\n",
  "application/views/welcome_message.php": "<h1>Hello</h1>\n",
  "application/views/rooms/list.php": "<?php echo form_open('admin/rooms/add'); ?></form>\n",
  "application/views/user/login.php": "<form></form>\n",
  "application/views/includes/template.php": "<?php $this->load->view('includes/header'); ?>\n<?php $this->load->view($main_content); ?>\n",
  "application/views/includes/header.php": "<nav></nav>\n",
  "application/views/errors/html/error_404.php": "<h1>Not found</h1>\n",
};

const to = async (file: string, project: Record<string, string>) => (await roadsFrom(file, project)).map((road) => road.replace(/^~/, "").replace(/^(application|app)\//, "")).sort();

test("a controller of CodeIgniter leads to the models, parts and pages it loads by name", async () => {
  assert.deepEqual(await to("application/controllers/admin/rooms.php", HOTEL), ["controllers/user.php", "core/MY_Controller.php", "helpers/money_helper.php", "libraries/Cart.php", "models/room_model.php", "models/user_model.php", "views/rooms/list.php"]);
  // The model in the comment isn't loaded, and the page in a variable is.
  assert.deepEqual(await to("application/controllers/user.php", HOTEL), ["models/user_model.php", "views/includes/template.php", "views/user/login.php"]);
});

test("an address leads to the controller that answers it", async () => {
  assert.deepEqual(await to("application/views/home.php", HOTEL), ["controllers/admin/rooms.php", "controllers/user.php"]);
  assert.deepEqual(await to("application/views/rooms/list.php", HOTEL), ["controllers/admin/rooms.php"]);
  assert.deepEqual(await to("application/config/routes.php", HOTEL), ["controllers/admin/rooms.php", "controllers/home.php", "controllers/user.php"]);
  assert.deepEqual(await to("application/config/autoload.php", HOTEL), ["helpers/money_helper.php", "libraries/Cart.php"]);
});

test("the copy of CodeIgniter in a site is left out, but not in CodeIgniter's own project", async () => {
  const paths = (map: Awaited<ReturnType<typeof mapOf>>) => map.files.map((f) => f.path).filter((path) => path.startsWith("system/"));
  assert.deepEqual(paths(await mapOf(HOTEL)), []);
  // Its own project only has the controller that every new site begins with.
  const own = Object.fromEntries(Object.entries(HOTEL).filter(([path]) => !/controllers\/(?!welcome)/.test(path)));
  assert.equal(paths(await mapOf(own)).length, 5);
  // A folder "system" of your own is yours.
  assert.equal(paths(await mapOf({ "app/main.py": "import system.clock\n", "system/clock.py": "def now():\n  return 1\n" })).length, 1);
  const site = await mapOf({ "application/controllers/Bill.php": controller("Bill", ""), "application/libraries/fpdf/fpdf.php": "<?php\nclass FPDF {}\n", "application/third_party/MX/Router.php": "<?php\nclass MX_Router {}\n", "application/libraries/Pdf_report.php": "<?php\nclass Pdf_report {}\n" });
  assert.deepEqual(site.files.map((f) => f.path).sort(), ["application/controllers/Bill.php", "application/libraries/Pdf_report.php"]);
  assert.equal((await mapOf({ "fpdf/fpdf.php": "<?php\nclass FPDF {}\n" })).files.length, 1);
});

test("the first tour of such a site starts at its addresses and stops at its own code", async () => {
  const stops = highlightsTour(await mapOf(HOTEL)).stops.map((s) => s.path);
  assert.equal(stops[1], "application/config/routes.php");
  for (const path of stops) assert.doesNotMatch(path, /config\/config|^index\.php|errors\//);
});

test("the next version of CodeIgniter, and sites without a toolkit, are connected too", async () => {
  const next = {
    "app/Config/Routes.php": "<?php\n$routes->get('/', 'Home::index');\n$routes->match(['get', 'post'], 'register', 'Users::register');\n$routes->get('login', 'Admin\\Users::login');\n",
    "app/Controllers/Home.php": "<?php namespace App\\Controllers;\n\nclass Home extends BaseController {\n  public function index() {\n    return redirect()->to('/login');\n  }\n}\n",
    "app/Controllers/BaseController.php": "<?php namespace App\\Controllers;\n\nclass BaseController {\n}\n",
    "app/Controllers/Admin/Users.php": "<?php namespace App\\Controllers\\Admin;\n\nclass Users {\n  public function login() { return view('login'); }\n}\n",
    "app/Views/login.php": "<form></form>\n",
  };
  assert.deepEqual(await to("app/Config/Routes.php", next), ["Controllers/Admin/Users.php", "Controllers/Home.php"]);
  assert.deepEqual(await to("app/Controllers/Home.php", next), ["Controllers/Admin/Users.php", "Controllers/BaseController.php"]);
  const own = {
    "app/controllers/Students.php": "<?php\nclass Students extends Controller {\n  public function index() {\n    $data['all'] = $this->model('Student_model')->all();\n    $this->view('templates/header', $data);\n    $this->view('students/index', $data);\n  }\n  public function add() {\n    header('Location: ' . BASEURL . '/home');\n  }\n}\n",
    "app/controllers/Home.php": "<?php\nclass Home extends Controller {\n}\n",
    "app/core/Controller.php": "<?php\nclass Controller {\n  public function view($view) { require_once '../app/views/' . $view . '.php'; }\n}\n",
    "app/models/Student_model.php": "<?php\nclass Student_model {\n}\n",
    "app/views/students/index.php": "<a href=\"<?= BASEURL; ?>/students/add\">Add</a>\n",
    "app/views/templates/header.php": "<nav></nav>\n",
  };
  assert.deepEqual(await to("app/controllers/Students.php", own), ["controllers/Home.php", "core/Controller.php", "models/Student_model.php", "views/students/index.php", "views/templates/header.php"]);
  assert.deepEqual(await to("app/views/students/index.php", own), ["controllers/Students.php"]);
});

test("the files of such a site say what they're for", async () => {
  const purposes = purposesOf(await mapOf(HOTEL)), says = (path: string) => purposes.get(path)?.text;
  assert.equal(says("application/views/rooms/list.php"), "A template for a page: rooms list.");
  assert.equal(says("application/views/includes/header.php"), "A part of a page: header.");
  assert.equal(says("application/views/includes/template.php"), "The layout for one kind of page: template.");
  assert.equal(says("application/index.html"), "Keeps visitors from looking into this folder.");
  assert.equal(says("application/.htaccess"), "Settings for the web server Apache: who may open this folder, and which address leads where.");
  assert.equal(says("application/config/autoload.php"), "Lists what the site loads for every page.");
  assert.equal(says("application/config/routes.php"), "Says which address leads to which code.");
  assert.equal(says("application/views/errors/html/error_404.php"), "What visitors see when something goes wrong: 404.");
  assert.equal(says("index.php"), "The web server opens this file first when someone visits the site.");
});

test("a question about such a site shows the page, the controller and the model", async () => {
  const stops = answerBySearch(await mapOf(HOTEL), "How is a room added?").stops.map((s) => s.path);
  for (const path of ["application/views/rooms/list.php", "application/controllers/admin/rooms.php", "application/models/room_model.php"]) assert.ok(stops.includes(path), `${path} is missing in ${stops.join(", ")}`);
});

test("a page that only keeps visitors out of a folder is in no answer, and its folder gets no sign before the code", async () => {
  const closed = "<!DOCTYPE html>\n<html>\n<head>\n\t<title>403 Forbidden</title>\n</head>\n<body>\n\n<p>Directory access is forbidden.</p>\n\n</body>\n</html>\n";
  const map = await mapOf({ ...HOTEL, "application/logs/index.html": closed, "application/cache/index.html": closed, "application/views/rooms/index.html": closed });
  assert.ok(map.files.filter((f) => /(logs|cache|rooms)\/index\.html$/.test(f.path)).every((f) => f.made));
  const stops = answerBySearch(map, "How are the rooms shown?").stops.map((s) => s.path);
  assert.ok(stops.length && !stops.some((path) => path.endsWith("index.html")), stops.join(", "));

  // Many folders of the same kind, with less of the project's own code than of these pages.
  const project: Record<string, string> = { "README.md": "# Big\n" };
  for (let i = 0; i < 40; i++) project[`logs/${String.fromCharCode(97 + (i % 26))}${i}/index.html`] = closed;
  for (let i = 0; i < 12; i++) project[`models/model${i}.php`] = `<?php\nclass Model${i} {\n  public function all() {}\n}\n`;
  const signs = districtSigns(planCity(await mapOf(project)), {}).sort((a, b) => b.priority - a.priority).map((s) => s.detail);
  assert.equal(signs[0], "models", signs.join(", "));
  assert.ok(signs.some((sign) => sign?.startsWith("logs")), signs.join(", "));
});

test("finding what PHP loads stays quick, whatever is in a file", () => {
  const many = 40_000, file = (path: string, content: string) => ({ path, content, bytes: content.length });
  const others = Array.from({ length: 2000 }, (_, i) => file(`application/controllers/c${i}.php`, `<?php\nclass C${i} extends C${i + 1} {}\n`));
  const hard: [string, string][] = [
    ["loads that never end", "->load->model(".repeat(many)], ["lists that never end", "->load->model(array(".repeat(many)], ["comments that never end", "/*".repeat(many)],
    ["addresses", "redirect('a/a/a/a/a/a/a/a');".repeat(many)], ["pages for later", "= 'a/a/a/a/a/a/a".repeat(many)], ["spaces", `$route['a']${" ".repeat(many)}`], ["page names", "page".repeat(many)],
    ["classes", "class a extends ".repeat(many)], ["routes", "$route['a(b'] = 'c0/d';\n".repeat(many)],
  ];
  for (const [name, content] of hard) for (const path of ["application/controllers/x.php", "application/config/routes.php"]) {
    const source = file(path, content), spent = quickest(500, () => () => new LoadedByName([...others, source]).usedBy(source));
    assert.ok(spent < 500, `${name} in ${path} took ${spent} ms`);
  }
});
