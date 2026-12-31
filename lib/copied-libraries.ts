// Libraries that people copied into a website, such as jQuery, Bootstrap and CKEditor. A copy of CKEditor has 400 files,
// so a small school system could look like a text editor with a few pages beside it. The files stay off the map, unless
// a page links to one of them.
//
// The name of a folder isn't enough. "js/leaflet" can also hold what someone wrote about maps, so the library's own file
// has to be in it, or the folders that it's published with. And it has to be among the files of a website.

import { dirOf, nameOf } from "./paths.ts";

/** The names without dashes, dots and capitals. */
const LIBRARIES = new Set(
  `jquery jqueryui bootstrap bootstrapsass fontawesome fontawesomefree fontawesomepro ionicons themify themifyicons simplelineicons
  materialdesignicons openiconic feather feathericons ckeditor ckeditor4 ckeditor5 tinymce summernote quill kindeditor ueditor umeditor wangeditor
  codemirror ace aceeditor prism prismjs highlightjs syntaxhighlighter mathjax katex datatables datatablesnet jqgrid footable xeditable
  select2 chosen icheck inputmask colorpicker daterangepicker flatpickr datepicker timepicker ionrangeslider parsley parsleyjs typeahead
  amcharts amcharts4 highcharts highstock chartjs chartist chartistjs echarts nvd3 d3 flot raphael morris morrisjs sparkline vectormap jvectormap jqvmap leaflet
  fullcalendar moment momentjs sweetalert sweetalert2 toastr dropzone plupload uploadify jstree dragula nprogress pace
  owlcarousel owlcarousel2 slick slickcarousel swiper lightbox lightbox2 fancybox magnificpopup flexslider bxslider nivoslider isotope masonry
  popper popperjs perfectscrollbar overlayscrollbars metismenu slimscroll iscroll smoothscroll superfish waypoints counterup modernizr html5shiv respond
  animate animatecss aos wow videojs pdfjs pdfmake viewerjs jszip mockjax requirejs handlebars underscore lodash backbone knockout angular angularjs
  switchery bourbon uikit semantic semanticui foundation materialize easyui jqueryeasyui layui`.split(/\s+/),
);
const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/** "bootstrap-datepicker" and "jquery-validation", but not "bootstrap-custom". */
const ADDED_TO = /^(jquery|bootstrap)[-_.](?!.*(custom|override|own|theme|init|main))\w/i;
const VERSION = /[-_.]v?\d+(\.\d+)+([-_.](dist|min|web|full|custom|master))*$/i;
/** "chartjs2" is the second version of chartjs. */
const isLibrary = (name: string) => [name, name.replace(/\d$/, "")].some((n) => LIBRARIES.has(plain(n.replace(VERSION, "")))) || ADDED_TO.test(name);
/** The start of a file's name that says nothing about which library it is, and the end. */
const isMainFileOf = (file: string, library: string) => {
  const found = /^(?:jquery[.-](?=\w+[.-]))?(.+?)(?:[.-](?:min|all|full|core|bundle|pkgd|slim|common|standard|basic|umd|esm|bootstrap\d?))*\.(js|css)$/i.exec(file);
  return !!found && plain(found[1]) === plain(library);
};

const FOR_BROWSERS = /^(public|static\w*|wwwroot|webroot|webcontent|webapp|www|htdocs|assets?|vendors?|plugins?|third[-_]?party)$/i;
const MAYBE_FOR_BROWSERS = /^(js|css|scripts?|styles?|javascripts?|stylesheets?|libs?|libraries|content|media|resources|framework|less|sass|scss)$/i;
/** People write their own code here, also when a folder in it is called after the library that it uses. */
const WRITTEN = /^(src|app|apps|components?|packages|modules|features|pages|routes|tests?|examples?|docs?)$/i;

/** True for a folder with files that a browser fetches as they are. */
export function isForBrowsers(folder: string): boolean {
  const parts = folder.split("/"), written = parts.reduce((last, part, i) => (WRITTEN.test(part) ? i : last), -1);
  return parts.slice(written + 1).some((part) => FOR_BROWSERS.test(part) || (written < 0 && MAYBE_FOR_BROWSERS.test(part)));
}

/** True for a folder that holds a library someone copied. `inside` are the names of what's directly in it. */
export function isCopiedLibrary(name: string, parent: string, inside: ReadonlySet<string>): boolean {
  // No library has a name this long, and it would take the patterns below too much time.
  const names = [...inside].filter((n) => n.length < 120);
  if (name.length > 120) return false;
  // Visual Studio puts what a project uses in "packages/Newtonsoft.Json.13.0.1".
  if (name === "packages") return names.filter((n) => /^[a-z][\w.-]*?\.\d+(\.\d+){1,3}(-[\w.]+)?$/i.test(n)).length > names.length / 2;
  if (!parent || !isForBrowsers(parent)) return false;
  const known = names.filter((n) => isLibrary(n) || isLibrary(n.replace(/(\.min)?\.(js|css)$/i, "")));
  if (/^libs?$/i.test(name) && /(^|\/)wwwroot$/i.test(parent)) return known.length > 0;
  // Someone put their own "style.css" next to "bootstrap.css".
  if (names.some((file) => /^(style|site|main|app|custom|scripts?)\.(js|css|less|scss)$/i.test(file))) return false;
  if (/^(vendors|third-party|3rd-?party)$/i.test(name)) return known.length > 0;
  if (/^(plugins?|libs?)$/i.test(name) && known.length >= 3 && known.length * 2 >= names.length) return true;
  if (VERSION.test(name) && /^(?!docs?|api|v?\d|version|release)[a-z]/i.test(name)) return true;
  if (!isLibrary(name)) return false;
  const library = name.replace(VERSION, "");
  if (known.length || names.some((file) => isMainFileOf(file, library))) return true;
  // Bootstrap's own styles come in some 40 pieces. A site that changes a few of its colours has two or three.
  if (names.length >= 8 && names.some((file) => /\.(less|scss)$/.test(file) && plain(file.replace(/\.\w+$/, "")) === plain(library))) return true;
  if ((names.length >= 20 && inside.has("mixins")) || inside.has("_bootstrap-sprockets.scss")) return true;
  if (["bower.json", "component.json", "package.json", "LICENSE", "LICENSE.txt", "LICENSE.md", "AUTHORS"].some((n) => inside.has(n))) return true;
  return inside.has("dist") || (inside.has("css") && ["js", "fonts", "font", "webfonts", "less", "scss", "img"].some((n) => inside.has(n)));
}

/** "jquery.autocomplete.js" among the files of a website: which library it's a copy of. */
export function copiedPlugin(path: string, project: string): string | undefined {
  const file = nameOf(path);
  const name = file.length < 120 ? /^(jquery[.-][\w.-]+?)([.-](min|pack|packed|vsdoc|intellisense))*\.(js|css)$/i.exec(file)?.[1] : undefined;
  if (!name || !isForBrowsers(dirOf(path)) || /[.-](custom|main|init|app|site|scripts?|functions?|ready|settings|config)$/i.test(name)) return undefined;
  // In the project of a plug-in it's what people wrote.
  const own = plain(project), rest = plain(name).replace(/^jquery/, "");
  return own.includes("jquery") || (own.length > 2 && rest.includes(own)) || (rest.length > 2 && own.includes(rest)) ? undefined : name;
}
