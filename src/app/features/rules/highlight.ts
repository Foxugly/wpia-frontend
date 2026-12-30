export interface Piece {
  text: string;
  hit: boolean;
}

/** Common short words of the questions (fr, nl, en, es, it), too frequent to be worth marking. */
const COMMON = new Set(
  [
    'avec dans pour quand quel quelle quels quelles sont cette leur peut elle',
    'voor zijn wordt wanneer welke deze naar',
    'that this with from when what which does have',
    'para como cuando esta este puede quando della sono come',
  ].flatMap((line) => line.split(' ')),
);

/** Same length as `text`, so that positions match: lower case, without accents. */
function plain(text: string): string {
  return [...text].map((c) => (c.length > 1 ? c : (c.normalize('NFD')[0].toLowerCase()[0] ?? c))).join('');
}

/** `text` cut around the words that start like a word searched for (« exclusion » marks « exclusions »). */
export function highlight(text: string, query: string): Piece[] {
  const words = plain(query).match(/[\p{L}\p{N}]+/gu) ?? [];
  const wanted = words.filter((w) => w.length > 3 && !COMMON.has(w)).map((w) => (w.length > 4 ? w.replace(/[sx]$/, '') : w));
  const out: Piece[] = [];
  const push = (piece: string, hit: boolean): void => {
    if (piece) out.push({ text: piece, hit });
  };
  let end = 0;
  if (wanted.length) {
    for (const match of plain(text).matchAll(/[\p{L}\p{N}]+/gu)) {
      if (!wanted.some((w) => match[0].startsWith(w))) continue;
      push(text.slice(end, match.index), false);
      end = match.index + match[0].length;
      push(text.slice(match.index, end), true);
    }
  }
  push(text.slice(end), false);
  return out;
}
