// One colour per language, so the skyline already hints at what each district is made of. Languages that
// are often used together are easy to tell apart. That's why Python isn't blue here, as it is on GitHub.
export const LANGUAGE_COLORS: Record<string, string> = {
  typescript: "#3178c6", tsx: "#8fd0f5", javascript: "#e8c547", python: "#2f7f53", go: "#0093a6",
  java: "#d97a00", kotlin: "#b999ff", rust: "#eda877", ruby: "#8e1a30", c: "#5f6671", cpp: "#f34b7d",
  c_sharp: "#8a4bb0", php: "#a39be0", swift: "#ff7a6b", dart: "#00b4ab", scala: "#a3245e", vue: "#41c08a",
  svelte: "#ff6a3d", css: "#8e3fc4", scss: "#d0588f", html: "#cf4a2a", pug: "#a86454", markdown: "#8f7c68", text: "#8f7c68", document: "#8f7c68",
  notebook: "#f37726", astro: "#ffa25e", less: "#4a3fb0", gdscript: "#478cbf", visual_basic: "#6a5cd8", shell: "#9aa13a", sql: "#c27b1a",
  image: "#f3b9d2", video: "#8c5a3c", audio: "#57a773", font: "#d3c6a2",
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
  kotlin: "Kotlin", rust: "Rust", ruby: "Ruby", c: "C", cpp: "C++", c_sharp: "C#", php: "PHP", swift: "Swift", dart: "Dart", gdscript: "GDScript (Godot)", visual_basic: "Visual Basic",
  pug: "Pug", scala: "Scala", vue: "Vue", svelte: "Svelte", css: "CSS", scss: "SCSS", html: "HTML", markdown: "Documents", notebook: "Notebooks", json: "JSON data",
  yaml: "YAML settings", toml: "TOML settings", shell: "Shell script", sql: "SQL", text: "Text", document: "PDFs and other documents", image: "Images", video: "Video", audio: "Audio", font: "Fonts",
  other: "Other files",
};
/** "c_sharp" → "C#" */
export const languageName = (language: string) => LANGUAGE_NAMES[language] ?? language.charAt(0).toUpperCase() + language.slice(1);
