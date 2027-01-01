// Where a long file or function name may go on to the next line.

/** The pieces a reader would split it into too: after "/", "_", "-", "+" and ".", and before a capital. */
export const piecesOf = (name: string): string[] => name.split(/(?<=[/_.+-])(?=[^/_.\s+-])|(?<=[a-z0-9])(?=[A-Z])/);

/** Words in our language are shorter than this, and fit on a line on any phone. */
const LONG_WORD = 24;

/** The pieces of a sentence. Only a name that's longer than any word is cut: "Look at test_|order_|of_|…", but "GitHub" and "1.5" stay whole. */
export function piecesOfText(text: string): string[] {
  const pieces = [""];
  for (const word of text.split(/(?<=\s)/)) {
    const [first, ...others] = word.length > LONG_WORD ? piecesOf(word) : [word];
    pieces.push(pieces.pop()! + first, ...others);
  }
  return pieces;
}

/** "SessionDelegate.swift" on lines of about `most` letters: "Session" and "Delegate.swift". What comes after the last dot never stands alone. */
export function onLines(name: string, most: number): string[] {
  const pieces = piecesOf(name);
  if (pieces.length > 1 && pieces.at(-2)!.endsWith(".")) pieces.push(pieces.splice(-2).join(""));
  const lines = [""];
  for (const piece of pieces) {
    if (lines.at(-1) && (lines.at(-1)! + piece).length > most) lines.push(piece);
    else lines.push(lines.pop()! + piece);
  }
  return lines;
}
