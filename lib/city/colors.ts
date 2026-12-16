// One colour per language, so the skyline already hints at what each district is made of.
export const LANGUAGE_COLORS: Record<string, string> = {
  typescript: "#3178c6", tsx: "#5a9bd8", javascript: "#e8c547", python: "#4b8bbe", go: "#00add8",
  java: "#e76f00", kotlin: "#a97bff", rust: "#dea584", ruby: "#cc342d", c: "#8a8f98", cpp: "#f34b7d",
  c_sharp: "#8a4bb0", php: "#777bb4", swift: "#f05138", dart: "#00b4ab", scala: "#c22d40", vue: "#41b883",
  svelte: "#ff3e00", css: "#a86fd1", scss: "#c6538c", html: "#e34c26", markdown: "#ab8a6d", text: "#ab8a6d", document: "#ab8a6d",
  astro: "#f2883a", less: "#7c6fd0", shell: "#7fae55", sql: "#d3a23a",
  image: "#e58fb1", video: "#d9663d", audio: "#57a773", font: "#b49a67",
};
const PLAIN_GREY = "#b4bac1";
export const colorOf = (language: string) => LANGUAGE_COLORS[language] ?? PLAIN_GREY;

/** The most common colours in a project, each once, with a name. Settings and data share one grey. */
export function colorKey(languages: string[], most = 6): { color: string; name: string }[] {
  const key = new Map<string, string>();
  for (const language of languages) {
    const color = colorOf(language);
    if (!key.has(color)) key.set(color, color === PLAIN_GREY ? "Settings and other files" : languageName(language));
  }
  return [...key].slice(0, most).map(([color, name]) => ({ color, name }));
}

const LANGUAGE_NAMES: Record<string, string> = {
  typescript: "TypeScript", tsx: "TypeScript with React", javascript: "JavaScript", python: "Python", go: "Go", java: "Java",
  kotlin: "Kotlin", rust: "Rust", ruby: "Ruby", c: "C", cpp: "C++", c_sharp: "C#", php: "PHP", swift: "Swift", dart: "Dart",
  scala: "Scala", vue: "Vue", svelte: "Svelte", css: "CSS", scss: "SCSS", html: "HTML", markdown: "Documents", json: "JSON data",
  yaml: "YAML settings", toml: "TOML settings", shell: "Shell script", sql: "SQL", text: "Text", document: "PDFs and other documents", image: "Images", video: "Video", audio: "Audio", font: "Fonts",
  other: "Other files",
};
/** "c_sharp" → "C#" */
export const languageName = (language: string) => LANGUAGE_NAMES[language] ?? language.charAt(0).toUpperCase() + language.slice(1);
