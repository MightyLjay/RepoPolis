// The README badge: a little road sign. GitHub shows it as a picture, so it can't load fonts.
// textLength keeps the words the same width, whichever font the reader's computer has.
const WORDS = "Explore this repo as a city";

export function badge(): string {
  const width = 222, height = 28;
  // Left to right: where a tower stands, how wide and how tall it is.
  const towers = [[11, 4, 8], [16, 5, 14], [22, 4, 10], [27, 3.5, 6]];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${WORDS}"><title>${WORDS}</title>
<rect width="${width}" height="${height}" rx="6" fill="#00664b"/><rect x="2" y="2" width="${width - 4}" height="${height - 4}" rx="4.5" fill="none" stroke="#fff" stroke-width="1.2"/>
${towers.map(([x, w, h], i) => `<rect x="${x}" y="${21 - h}" width="${w}" height="${h}" fill="${i === 1 ? "#ffb224" : "#fff"}"/>`).join("")}
<text x="39" y="18.6" textLength="170" lengthAdjust="spacingAndGlyphs" fill="#fff" font-family="Overpass,'Segoe UI',Helvetica,Arial,sans-serif" font-size="13" font-weight="700">${WORDS}</text></svg>`;
}
