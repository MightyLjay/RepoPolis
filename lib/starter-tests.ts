// The sample test that a toolkit puts in every new project: "renders learn react link", "testBasicTest", "addition_isCorrect".
// It shows that tests can run there, and says nothing about the project. Many projects still have it as it came.
import { isItsOwn } from "./starter-readmes.ts";

/** Where a toolkit puts its sample, and what the tests in it are called. With one more test in it, somebody wrote there. */
const SAMPLES: [toolkit: string, place: RegExp, names: RegExp][] = [
  ["Create React App", /(^|\/)App\.(test|spec)\.[jt]sx?$/, /^renders (learn react link|without crashing)$/],
  ["Laravel", /(^|\/)ExampleTest\.php$/, /^(test_?)?(example|basic_?(test|example)|that[_ ]true[_ ]is[_ ]true|(the[_ ]application[_ ])?returns[_ ]a[_ ]successful[_ ]response)$/i],
  ["CodeIgniter", /(^|\/)(HealthTest|Example(Database|Session)Test)\.php$/, /^test(IsDefinedAppPath|BaseUrlHasBeenSet|ModelFindAll|SoftDeleteLeavesRow|SessionSimple)$/],
  ["Android Studio", /(^|\/)Example(Unit|Instrumented)Test\.(kt|java)$/, /^(addition_isCorrect|useAppContext)$/],
  ["Spring Boot", /Tests?\.(java|kt)$/, /^contextLoads$/],
  ["Flutter", /_test\.dart$/, /^Counter increments smoke test$/],
  ["NestJS", /(^|\/)app\.(e2e-spec|controller\.spec)\.ts$/, /^(should return "Hello World!"|\/ \(GET\))$/],
  ["Angular", /\.spec\.ts$/, /^should (create( the app| an instance)?|be created|have (as title|the) .{1,80}|render title( in a h1 tag)?)$/],
  ["Xcode", /\.swift$/, /^(example|test(Example|PerformanceExample|Launch|LaunchPerformance))$/],
  ["Visual Studio", /\.cs$/, /^(Test1|TestMethod1)$/],
  ["Vue", /(^|\/)(HelloWorld|App|example)\.(spec|test|cy)\.[jt]sx?$/, /^((mounts )?renders properly|renders props\.msg when passed|visits the app root url)$/i],
  ["SvelteKit", /\.(test|spec)\.[jt]s$/, /^adds 1 \+ 2 to equal 3$/],
  ["Expo", /(^|\/)StyledText-test\.[jt]sx?$/, /^renders correctly$/],
];
/** What gets a test ready or clears up after it. */
const AROUND_A_TEST = /^(main|set_?up|tear_?down)(WithError)?$/i;
/** Ruby on Rails writes this for every new model, and RSpec does the same in its own words. */
const STILL_TO_WRITE = /^ *# *test "(the truth|connects with cookies)" do$|^ *pending "add some examples to \(or delete\)/m, WRITTEN_IN_RUBY = /^ *(test|it|specify|scenario|should) ["']|^ *def test_/m;
/** The longest of them has 42 lines. */
const MOST_LINES = 60, FURTHEST = 5000;

/** "Laravel" for the test that Laravel puts in a new project, when nobody added one to it. */
export function starterTestOf(path: string, content: string, repo: { name: string; owner?: string }): string | undefined {
  if (content.length > FURTHEST || content.split("\n").length > MOST_LINES) return undefined;
  if (/_(test|spec)\.rb$/.test(path)) return STILL_TO_WRITE.test(content) && !WRITTEN_IN_RUBY.test(content) ? "Ruby on Rails" : undefined;
  const samples = SAMPLES.filter(([toolkit, place]) => place.test(path) && !isItsOwn(toolkit, repo));
  if (!samples.length) return undefined;
  const names = [
    ...Array.from(content.matchAll(/\b(?:it|test|testWidgets)\s*\(\s*(?:'([^'\n]*)'|"([^"\n]*)"|`([^`\n]*)`)/g), ([, a, b, c]) => a ?? b ?? c),
    ...Array.from(content.matchAll(/\b(?:fun|func|function|void)\s+(\w+)\s*\(/g), ([, name]) => name).filter((name) => !AROUND_A_TEST.test(name)),
  ];
  if (!names.length || (names.includes("/ (GET)") && !content.includes("Hello World!"))) return undefined;
  return samples.find(([, , known]) => names.every((name) => known.test(name)))?.[0];
}
