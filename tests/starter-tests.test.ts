import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch, highlightsTour, suggestQuestions } from "../lib/local-answer.ts";
import { purposesOf } from "../lib/purpose.ts";
import { relevantFiles } from "../lib/relevant.ts";
import { starterTestOf } from "../lib/starter-tests.ts";
import { mapOf, quickest } from "./helpers.ts";

const shop = { name: "my-shop", owner: "kim" }, QUESTION = "How is it tested?";
const REACT = "import { render, screen } from '@testing-library/react';\nimport App from './App';\n\ntest('renders learn react link', () => {\n  render(<App />);\n  expect(screen.getByText(/learn react/i)).toBeInTheDocument();\n});\n";
const LARAVEL = "<?php\n\nnamespace Tests\\Unit;\n\nuse PHPUnit\\Framework\\TestCase;\n\nclass ExampleTest extends TestCase\n{\n    /**\n     * A basic test example.\n     */\n    public function test_that_true_is_true(): void\n    {\n        $this->assertTrue(true);\n    }\n}\n";
const FLUTTER = "import 'package:flutter_test/flutter_test.dart';\nimport 'package:shop/main.dart';\n\nvoid main() {\n  testWidgets('Counter increments smoke test', (WidgetTester tester) async {\n    await tester.pumpWidget(const MyApp());\n    expect(find.text('0'), findsOneWidget);\n  });\n}\n";
const NEST = 'describe("AppController", () => {\n  let app: TestingModule;\n  beforeEach(async () => { app = await Test.createTestingModule({}).compile(); });\n  it(\'should return "Hello World!"\', () => {\n    expect(appController.getHello()).toBe("Hello World!");\n  });\n});\n';
const ANGULAR = "describe('CartComponent', () => {\n  beforeEach(async () => {});\n  it('should create', () => {\n    expect(component).toBeTruthy();\n  });\n});\n";
const SAMPLES: [string, string, string][] = [
  ["Create React App", "client/src/App.test.js", REACT],
  ["Laravel", "tests/Unit/ExampleTest.php", LARAVEL],
  ["Laravel", "tests/Feature/ExampleTest.php", "<?php\n\nit('returns a successful response', function () {\n    $this->get('/')->assertStatus(200);\n});\n"],
  ["Android Studio", "app/src/test/java/com/shop/ExampleUnitTest.kt", "class ExampleUnitTest {\n    @Test\n    fun addition_isCorrect() {\n        assertEquals(4, 2 + 2)\n    }\n}\n"],
  ["Spring Boot", "src/test/java/com/shop/ShopApplicationTests.java", "@SpringBootTest\nclass ShopApplicationTests {\n\n\t@Test\n\tvoid contextLoads() {\n\t}\n\n}\n"],
  ["Flutter", "test/widget_test.dart", FLUTTER],
  ["NestJS", "src/app.controller.spec.ts", NEST],
  ["Angular", "src/app/cart/cart.component.spec.ts", ANGULAR],
  ["Angular", "src/app/models/loaf.spec.ts", "describe('Loaf', () => {\n  it('should create an instance', () => {\n    expect(new Loaf()).toBeTruthy();\n  });\n});\n"],
  ["Xcode", "ShopTests/ShopTests.swift", "final class ShopTests: XCTestCase {\n    override func setUpWithError() throws {}\n    func testExample() throws {}\n    func testPerformanceExample() throws {\n        measure {}\n    }\n}\n"],
  ["Ruby on Rails", "test/models/cart_test.rb", 'require "test_helper"\n\nclass CartTest < ActiveSupport::TestCase\n  # test "the truth" do\n  #   assert true\n  # end\nend\n'],
  ["Ruby on Rails", "test/channels/application_cable/connection_test.rb", 'class ApplicationCable::ConnectionTest < ActionCable::Connection::TestCase\n  # test "connects with cookies" do\n  #   connect\n  # end\nend\n'],
  ["Ruby on Rails", "spec/models/cart_spec.rb", "RSpec.describe Cart, type: :model do\n  pending \"add some examples to (or delete) #{__FILE__}\"\nend\n"],
];

test("the sample test of a toolkit is known", () => {
  for (const [toolkit, path, content] of SAMPLES) assert.equal(starterTestOf(path, content, shop), toolkit, path);
  assert.equal(starterTestOf("client\\App.test.js", REACT.replaceAll("\n", "\r\n"), shop), undefined); // no such place
  assert.equal(starterTestOf("App.test.js", REACT.replaceAll("\n", "\r\n"), shop), "Create React App");
});

test("with one more test in it, somebody wrote there", () => {
  const more: [string, string][] = [
    ["src/App.test.js", `${REACT}\ntest('adds bread to the cart', () => {});\n`],
    ["tests/Unit/ExampleTest.php", LARAVEL.replace("    /**", "    public function test_a_loaf_costs_two_euros(): void\n    {\n    }\n\n    /**")],
    ["test/widget_test.dart", FLUTTER.replace("Counter increments smoke test", "Shows the bread")],
    ["src/app/cart/cart.component.spec.ts", ANGULAR.replace("  it(", "  it('should add bread', () => {});\n  it(")],
    ["test/models/cart_test.rb", 'class CartTest < ActiveSupport::TestCase\n  # test "the truth" do\n  # end\n  test "adds bread" do\n  end\nend\n'],
    ["test/app.e2e-spec.ts", "describe('App', () => {\n  it('/ (GET)', () => request(app).get('/').expect(200).expect('Fresh bread'));\n});\n"],
    ["src/App.test.js", "import './setup';\n"], // no test that we can see
  ];
  for (const [path, content] of more) assert.equal(starterTestOf(path, content, shop), undefined, path);
  // In the toolkit's own project, it's about the project.
  assert.equal(starterTestOf("tests/Unit/ExampleTest.php", LARAVEL, { owner: "laravel", name: "laravel" }), undefined);
});

const code = { "src/index.js": 'import App from "./App.js";\nApp();\n', "src/App.js": 'import { cart } from "./cart.js";\nexport default function App() { return cart(); }\n', "src/cart.js": "export function cart() { return 1; }\nexport function addToCart() { return 2; }\n" };

test("a project with only a sample isn't said to be tested", async () => {
  const map = await mapOf({ ...code, "src/App.test.js": REACT, "src/setupTests.js": "import '@testing-library/jest-dom';\n" });
  const { text, stops, diagram } = answerBySearch(map, QUESTION);
  assert.equal(text, "The only tests on this map came with Create React App. They say little or nothing about this project.");
  assert.deepEqual([stops, diagram], [[], null]);
  assert.ok(!suggestQuestions(map).includes(QUESTION));
  assert.ok(!highlightsTour(map).stops.some((s) => s.title === "The inspector"));
  assert.equal(purposesOf(map).get("src/App.test.js")?.text, "The test that Create React App puts in every new project. It says little or nothing about this one.");
  // The AI can still read it, and say what's in it.
  assert.ok(relevantFiles(map, QUESTION).some((m) => m.file.path === "src/App.test.js"));
});

test("a test that people wrote comes before the sample, also when it's shorter", async () => {
  const own = 'import { cart } from "./cart.js";\ntest("the cart starts with one", () => { cart(); });\n';
  const map = await mapOf({ ...code, "src/App.test.js": REACT, "src/cart.test.js": own });
  assert.equal(highlightsTour(map).stops.find((s) => s.title === "The inspector")?.path, "src/cart.test.js");
  assert.deepEqual(answerBySearch(map, QUESTION).stops.map((s) => s.path), ["src/cart.test.js"]);
});

test("a test for a new part of an app says what wrote it", async () => {
  const map = await mapOf({ ...code, "src/app/cart/cart.component.spec.ts": ANGULAR });
  assert.equal(purposesOf(map).get("src/app/cart/cart.component.spec.ts")?.text, "The test that Angular writes for every new part of an app. It says little or nothing about this one.");
});

test("a hostile test file is read quickly", () => {
  const files: [string, string][] = [["a.spec.ts", `${"it( ".repeat(1200)}`], ["a_test.rb", " ".repeat(4900)], ["a_test.rb", `${" ".repeat(70)}\n`.repeat(59)], ["ATests.java", "void ".repeat(900)], ["a.spec.ts", "it('".repeat(1100)]];
  const time = quickest(50, () => () => files.forEach(([path, content]) => starterTestOf(path, content, shop)));
  assert.ok(time < 50, `${time} ms`);
});
