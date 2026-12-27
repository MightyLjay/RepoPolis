// Day or night, as the visitor last chose it with the button. Without a choice the site follows their system.
const KEY = "repopolis:time";

/** True for night, false for day, null when the visitor never chose. */
export function savedNight(): boolean | null {
  if (typeof window === "undefined") return null;
  try {
    const time = localStorage.getItem(KEY);
    return time === "night" ? true : time === "day" ? false : null;
  } catch {
    return null; // the browser may refuse to keep anything
  }
}

export function saveNight(night: boolean): void {
  try {
    localStorage.setItem(KEY, night ? "night" : "day");
  } catch {} // then the choice lasts until the page closes
}

/** Colours the page for this time of day. For null, the style sheet looks at the visitor's system. */
export function colourPage(night: boolean | null): void {
  if (night === null) delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = night ? "night" : "day";
}

/** The same for a saved choice, as text to run before the page is drawn. Later, the wrong colours would flash first. */
export const BEFORE_DRAWING = `try{const t=localStorage.getItem("${KEY}");if(t==="day"||t==="night")document.documentElement.dataset.theme=t}catch{}`;
