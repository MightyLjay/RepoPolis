// Pages that a tool made from the notes in the code, such as Javadoc and Doxygen: one for every class. Of Retrofit's
// 1,100 files half are such pages. They say again what the code says, so they stay off the map, unless a page links to them.
//
// The name of a folder isn't enough, because in "docs/api" people also write themselves. Every tool puts a few files of
// its own beside the pages, so a folder counts when it has those.

type Names = ReadonlySet<string>;
const some = (...names: string[]) => (inside: Names) => names.some((name) => inside.has(name));
const all = (...names: string[]) => (inside: Names) => names.every((name) => inside.has(name));
const like = (pattern: RegExp) => (inside: Names) => [...inside].some((name) => name.length < 120 && pattern.test(name));

/** What stands in the top folder of the pages. All the tests in a row have to be true. */
const TOOLS: ((inside: Names) => boolean)[][] = [
  // Javadoc, from the oldest to the newest
  [some("index-all.html", "index-files", "allclasses-index.html", "allclasses-noframe.html"), some("package-list", "element-list"), some("help-doc.html", "overview-tree.html", "stylesheet.css")],
  // Dokka, for Kotlin. A small site can have a "navigation.html" of its own beside its scripts and styles.
  [all("index.html", "navigation.html", "scripts", "styles"), some("package-list", "ui-kit")],
  [some("package-list"), some("alltypes", "index-outline.html"), some("style.css", "index.html")],
  // Doxygen, for C and C++
  [all("doxygen.css", "index.html"), some("dynsections.js", "tabs.css", "menudata.js")],
  // Sphinx, for Python
  [some("searchindex.js"), some("genindex.html", "objects.inv"), some("_static")],
  // pydoctor
  [all("moduleIndex.html", "classIndex.html", "index.html")],
  // TypeDoc and JSDoc
  [all("index.html", "assets"), some("modules.html", "globals.html", "hierarchy.html"), some("classes", "interfaces", "functions", "modules", "types")],
  [all("index.html", "scripts", "styles"), like(/\.[cm]?[jt]sx?\.html$/)],
  // phpDocumentor, the first one and today's
  [all("elementindex.html", "index.html"), like(/^classtrees_.+\.html$/)],
  [all("index.html", "graphs", "classes"), some("indices", "reports"), some("packages", "namespaces")],
  // rustdoc
  [some("static.files", "crates.js", "rustdoc.css"), some("search-index.js", "settings.html", "help.html")],
  // YARD and RDoc, for Ruby
  [all("class_list.html", "method_list.html", "index.html")],
  [all("created.rid", "index.html")],
  // ExDoc, Jazzy (for Swift), dartdoc and DocFX
  [all("api-reference.html", "search.html", "404.html")],
  [all("undocumented.json", "index.html"), some("docsets", "search.json")],
  [all("__404error.html", "static-assets", "index.html")],
  [all("xrefmap.yml", "toc.html", "index.html")],
];

/** True for a folder with pages that a tool made from the code. `inside` are the names of what's directly in it. */
export const holdsReferencePages = (inside: Names): boolean => inside.size > 2 && TOOLS.some((tests) => tests.every((test) => test(inside)));
