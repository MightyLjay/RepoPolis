import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch, highlightsTour, suggestQuestions } from "../lib/local-answer.ts";
import { libraryIn } from "../lib/made.ts";
import { purposesOf } from "../lib/purpose.ts";
import { relevantFiles } from "../lib/relevant.ts";
import { mapOf, quickest } from "./helpers.ts";

async function purposes(files: Record<string, string>) {
  const says = purposesOf(await mapOf(files));
  return Object.fromEntries([...says].map(([path, { text }]) => [path, text]));
}

test("the files that Laravel puts in every project say what they're for", async () => {
  const is = await purposes({
    "routes/console.php": "<?php\nArtisan::command('inspire', function () {});\n",
    "routes/channels.php": "<?php\nBroadcast::channel('orders', fn () => true);\n",
    "bootstrap/app.php": "<?php\n$app = new Illuminate\\Foundation\\Application();\nreturn $app;\n",
    "resources/js/bootstrap.js": "window._ = require('lodash');\n",
    "resources/js/app.js": "require('./bootstrap');\n",
    "webpack.mix.js": "const mix = require('laravel-mix');\nmix.js('resources/js/app.js', 'public/js');\n",
    "public/web.config": "<configuration></configuration>\n",
    "resources/lang/en/auth.php": "<?php\nreturn ['failed' => 'Wrong password.'];\n",
    "lang/pt-BR/front/login.php": "<?php\nreturn ['title' => 'Entrar'];\n",
    "application/language/dutch/upload_lang.php": "<?php\n$lang['upload_failed'] = 'Mislukt';\n",
  });
  assert.equal(is["routes/console.php"], "Commands for this site that people run by hand, or that run at set times.");
  assert.equal(is["routes/channels.php"], "Says who may follow the live messages that the site sends out.");
  assert.equal(is["bootstrap/app.php"], "Puts the site together before it answers a visitor.");
  assert.equal(is["resources/js/bootstrap.js"], "Loads what all scripts of the site need, such as the library that talks to the server.");
  assert.equal(is["resources/js/app.js"], "The scripts of the site start here.");
  assert.equal(is["webpack.mix.js"], "Settings for Laravel Mix, which packs the site's scripts and styles.");
  assert.equal(is["public/web.config"], "Settings for the site when Microsoft's web server runs it.");
  assert.equal(is["resources/lang/en/auth.php"], "The app's texts in one language: en, for auth.");
  assert.equal(is["lang/pt-BR/front/login.php"], "The app's texts in one language: pt-BR, for login.");
  assert.equal(is["application/language/dutch/upload_lang.php"], "The app's texts in one language: dutch, for upload.");
});

test("so do those of Visual Studio and Flutter, and the settings of well-known tools", async () => {
  const is = await purposes({
    "Shop/App.config": "<configuration />\n",
    "Shop/packages.config": "<packages />\n",
    "Shop/Web.Release.config": "<configuration />\n",
    "Shop/Global.asax": '<%@ Application Codebehind="Global.asax.cs" %>\n',
    "Shop/My Project/Resources.resx": "<root></root>\n",
    "Shop/Resources.nl-NL.resx": "<root></root>\n",
    "Shop/Orders.resx": "<root></root>\n",
    ".metadata": "version:\n  channel: stable\n",
    "ios/Runner/main.m": "int main() { return 0; }\n",
    "ios/Flutter/AppFrameworkInfo.plist": "<plist></plist>\n",
    ".jshintrc": "{}\n",
    ".browserslistrc": "last 2 versions\n",
    "tsdown.config.ts": "export default {};\n",
    "fonts/OFL.txt": "SIL OPEN FONT LICENSE\n",
    "MIT-LICENSE": "Copyright\n",
  });
  assert.equal(is["Shop/App.config"], "Settings for the program, such as which version of .NET it needs.");
  assert.equal(is["Shop/packages.config"], "Lists the outside packages this project needs, for Visual Studio.");
  assert.match(is["Shop/Web.Release.config"], /^What changes in the main settings/);
  assert.equal(is["Shop/Global.asax"], "Tells ASP.NET which code runs when the site starts.");
  assert.equal(is["Shop/My Project/Resources.resx"], "Pictures and texts that the program uses.");
  assert.equal(is["Shop/Resources.nl-NL.resx"], "The app's texts in one language: nl-NL.");
  assert.equal(is["Shop/Orders.resx"], "Pictures and texts that the program uses: orders.");
  assert.equal(is[".metadata"], "Remembers which version of Flutter made this project. A tool writes it.");
  assert.equal(is["ios/Runner/main.m"], "The iPhone app starts here.");
  assert.match(is["ios/Flutter/AppFrameworkInfo.plist"], /Flutter puts this file in every project/);
  assert.equal(is[".jshintrc"], "Settings for JSHint, which finds mistakes in the code.");
  assert.equal(is[".browserslistrc"], "Says which browsers the site has to work in.");
  assert.equal(is["tsdown.config.ts"], "Settings for tsdown, which bundles the code.");
  assert.equal(is["fonts/OFL.txt"], "The licence of a font: what others may do with it.");
  assert.equal(is["MIT-LICENSE"], "The licence: what others may do with this code.");
});

test("a file of the project's own that only looks like one of those keeps its own sentence", async () => {
  const is = await purposes({
    "drizzle.config.ts": "export default { out: './db' };\n",
    "drizzle.config.test.ts": 'import config from "./drizzle.config";\ntest("out", () => config);\n',
    "src/lang/go/parser.php": "<?php\nfunction parseGo($text) { return $text; }\n",
    "resources/js/app.js": "export function openMenu() {}\nexport function closeMenu() {}\n",
    "app/console.php": "<?php\nfunction clearCache() {}\n",
    "src/license.ts": "export function checkLicense() {}\n",
  });
  assert.equal(is["drizzle.config.test.ts"], "Checks that drizzle.config.ts works.");
  assert.doesNotMatch(is["src/lang/go/parser.php"], /texts/);
  assert.match(is["resources/js/app.js"], /open menu and close menu/);
  assert.match(is["app/console.php"], /clear cache/);
  assert.doesNotMatch(is["src/license.ts"], /what others may do/);
});

/** A small school site in Django, which wants an empty file in every folder. */
const SCHOOL = {
  "README.md": "# School\n",
  "school/settings.py": "DEBUG = True\n",
  "school/urls.py": "from students import views\n",
  "students/__init__.py": "",
  "students/views.py": "from students.models import Student\n\ndef add_student(request):\n    return Student\n",
  "students/models.py": "class Student:\n    pass\n",
  "student_classes/__init__.py": "",
  "student_classes/models.py": "class StudentClass:\n    pass\n",
  "students/student.txt": "",
};

test("an answer doesn't stop at an empty file", async () => {
  const map = await mapOf(SCHOOL);
  const stops = answerBySearch(map, "How is a student added?").stops.map((s) => s.path);
  assert.ok(stops.includes("students/views.py"));
  assert.deepEqual(stops.filter((path) => /__init__|\.txt/.test(path)), []);
  // Someone who names it still gets it.
  assert.ok(relevantFiles(map, "What is student.txt for?").some((m) => m.file.path === "students/student.txt"));
  // Nor does the site suggest a question that only an empty file fits.
  const empty = await mapOf({ "README.md": "# Bank\n", "main.c": "int main() { return 0; }\n", "server.txt": "", "upload.txt": "" });
  for (const question of suggestQuestions(empty)) assert.ok(answerBySearch(empty, question).stops.length, question);
});

test("an icon font that someone copied isn't called code that people wrote themselves", async () => {
  const top = "/*!\n *  Material Design Iconic Font by Sergey Kupletsky (@zavoloklom) - http://example.com/iconic-font/\n *  License - http://example.com/license (Font: SIL OFL 1.1, CSS: MIT License)\n */\n";
  const shop = { name: "shop", owner: "ana" };
  assert.equal(libraryIn("public/fonts/css/iconic-font.css", top, shop), "Material Design Iconic Font");
  assert.equal(libraryIn("public/css/shop.css", "/* Shop by Ana - http://example.com, MIT license */\n", shop), undefined);
  assert.equal(libraryIn("src/iconic-font.css", top, shop), undefined);
  assert.equal(libraryIn("public/css/look.css", "/* Look by Ana - http://example.com */\n", { name: "site" }), undefined); // no licence
  const map = await mapOf({ "README.md": "# Shop\n", "index.php": '<link rel="stylesheet" href="public/fonts/css/iconic-font.css"><?php echo 1;\n', "app/cart.php": `<?php\nfunction total() {\n${"  add();\n".repeat(30)}}\n`, "public/fonts/css/iconic-font.css": top + ".a:before { content: 'a' }\n".repeat(900) });
  assert.ok(!highlightsTour(map).stops.some((s) => s.path.endsWith("iconic-font.css")));
  const time = quickest(500, () => () => libraryIn("public/a.css", `/* ${"a by b - ".repeat(40_000)}`, shop));
  assert.ok(time < 500, `${time} ms`);
});
