// Flutter writes the same files for Windows, Mac, Linux, Android and iPhone in every app. They don't answer questions about the app itself.
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerBySearch } from "../lib/local-answer.ts";
import { fromFlutter } from "../lib/platforms.ts";
import { filesWithTests, purposesOf } from "../lib/purpose.ts";
import type { RepoFile } from "../lib/types.ts";
import { mapOf, quickest } from "./helpers.ts";

const WINDOW = '#include "flutter_window.h"\n\nLRESULT FlutterWindow::MessageHandler(HWND window, UINT message) {\n  return HandleRequest(window, message);\n}\n\nvoid FlutterWindow::HandleRequest(HWND window, UINT message) {\n}\n';
/** An app as Flutter makes it, with a screen and a service that someone wrote. */
const APP = {
  "pubspec.yaml": "name: notes\nversion: 1.0.0+1\n",
  "lib/main.dart": "import 'package:notes/screens/home_screen.dart';\n\nvoid main() {\n  runApp(const HomeScreen());\n}\n",
  "lib/screens/home_screen.dart": "import 'package:notes/services/request_service.dart';\n\nclass HomeScreen extends StatelessWidget {\n  Widget build(BuildContext context) => Scaffold(body: Text('Notes'));\n}\n",
  "lib/services/request_service.dart": "class RequestService {\n  Future<void> sendRequest() async {}\n}\n",
  "android/settings.gradle.kts": 'include(":app")\n',
  "android/app/src/main/AndroidManifest.xml": "<manifest>\n  <application android:label=\"notes\" />\n</manifest>\n",
  "android/app/src/main/kotlin/com/example/notes/MainActivity.kt": "package com.example.notes\n\nimport io.flutter.embedding.android.FlutterActivity\n\nclass MainActivity : FlutterActivity()\n",
  "android/app/src/main/res/values/styles.xml": "<resources>\n  <style name=\"LaunchTheme\" />\n</resources>\n",
  "ios/Runner/Info.plist": "<plist>\n</plist>\n",
  "ios/Runner.xcodeproj/project.xcworkspace/xcshareddata/WorkspaceSettings.xcsettings": "<plist>\n</plist>\n",
  "ios/Runner/Assets.xcassets/LaunchImage.imageset/Contents.json": '{ "images": [] }\n',
  "windows/runner/flutter_window.cpp": WINDOW,
  "windows/runner/flutter_window.h": "// A window that does nothing but host a Flutter view.\nclass FlutterWindow {\n public:\n  void HandleRequest();\n};\n",
  "windows/runner/main.cpp": '#include "flutter_window.h"\n\nint APIENTRY wWinMain() {\n  return 0;\n}\n',
};
const pathsFor = (map: Awaited<ReturnType<typeof mapOf>>, question: string) => answerBySearch(map, question).stops.map((s) => s.path);

test("a question about the app leads to what people wrote, and one about Windows to Flutter's file", async () => {
  const map = await mapOf(APP);
  assert.deepEqual(pathsFor(map, "How are requests handled?"), ["lib/services/request_service.dart"]);
  assert.deepEqual(pathsFor(map, "How are images loaded?"), []);
  assert.ok(pathsFor(map, "How does the window work on Windows?").includes("windows/runner/flutter_window.cpp"));
  assert.ok(pathsFor(map, "What does flutter_window.cpp do?").includes("windows/runner/flutter_window.cpp"));
  assert.ok(pathsFor(map, "What is MainActivity?").includes("android/app/src/main/kotlin/com/example/notes/MainActivity.kt"));
});

test("without settings of its own, an app shows where it's set up", async () => {
  const { text, stops } = answerBySearch(await mapOf(APP), "Where are the settings?");
  assert.equal(text, "3 files fit your question. The best match comes first.");
  assert.deepEqual(stops.map((s) => s.path).sort(), ["android/app/src/main/AndroidManifest.xml", "ios/Runner/Info.plist", "pubspec.yaml"]);
  assert.match(stops.find((s) => s.path === "pubspec.yaml")!.caption, /^The app's version, outside packages, pictures and fonts are set here\./);
  const withSettings = await mapOf({ ...APP, "lib/screens/settings_screen.dart": "class SettingsScreen extends StatelessWidget {\n  Widget build(BuildContext context) => Scaffold(body: Text('Settings'));\n}\n" });
  assert.deepEqual(pathsFor(withSettings, "Where are the settings?"), ["lib/screens/settings_screen.dart"]);
});

test("Flutter's own files say what they're for, and that nobody here wrote them", async () => {
  const says = purposesOf(await mapOf(APP));
  for (const [path, text] of Object.entries({
    "windows/runner/flutter_window.cpp": "The window of the app on Windows. Flutter puts this file in every project.",
    "windows/runner/flutter_window.h": "The window of the app on Windows. Flutter puts this file in every project.",
    "windows/runner/main.cpp": "Opens the app on Windows. Flutter puts this file in every project.",
    "android/app/src/main/kotlin/com/example/notes/MainActivity.kt": "Opens the app on Android. Flutter puts this file in every project.",
    "ios/Runner/Assets.xcassets/LaunchImage.imageset/Contents.json": "What an iPhone shows while the app opens. Flutter puts this file in every project.",
  })) assert.deepEqual(says.get(path), { text, by: "map" });
  assert.doesNotMatch(says.get("lib/services/request_service.dart")!.text, /Flutter/);
});

test("a file counts as the app's own as soon as someone wrote in it, or when there's no Flutter", async () => {
  const activity = "android/app/src/main/kotlin/com/example/notes/MainActivity.kt";
  const changed = await mapOf({ ...APP, [activity]: `${APP[activity]}${"// Talks to the camera.\n".repeat(10)}fun openCamera() {\n}\n` });
  assert.ok(!changed.files.find((f) => f.path === activity)!.made);
  assert.ok(pathsFor(changed, "How does the camera work?").includes(activity));
  const without = await mapOf(Object.fromEntries(Object.entries(APP).filter(([path]) => path !== "pubspec.yaml")));
  assert.ok(without.files.every((f) => f.starter !== "Flutter"));
  // An untouched app in a folder, and a sample test that isn't one of these files.
  const nested = await mapOf({ ...Object.fromEntries(Object.entries(APP).map(([path, text]) => [`mobile/${path}`, text])), "server/windows/runner/main.cpp": "int main() {\n  return 0;\n}\n" });
  assert.equal(nested.files.find((f) => f.path === "mobile/windows/runner/main.cpp")!.starter, "Flutter");
  assert.equal(nested.files.find((f) => f.path === "server/windows/runner/main.cpp")!.starter, undefined);
  assert.equal(filesWithTests(nested).length, 0);
  assert.equal(answerBySearch(nested, "How is it tested?").text, "There are no tests on this map.");
});

test("a project with thousands of files and apps stays quick", () => {
  const files = Array.from({ length: 200 }, (_, a) => ["pubspec.yaml", ...Array.from({ length: 20 }, (_, i) => `windows/runner/${"x".repeat(200)}${i}.cpp`)].map((path) => ({ path: `app${a}/${path}`, lines: 10 }) as RepoFile)).flat();
  assert.ok(quickest(150, () => () => fromFlutter(files)) < 150);
});
