import { CarryPair, CarryReference } from '../../api';

/** A number quoted in the interpretation, and the one it becomes (null: no mapping). */
export interface Renumbering {
  number: string;
  to: string | null;
}

/**
 * Where each quoted number goes: one of the interpretation's own articles follows what is ticked
 * for it (its new number first, then the suggestions); any other one, the API's mapping.
 */
export function renumberings(references: CarryReference[], pairs: CarryPair[], ticked: Set<number>): Renumbering[] {
  return references.map((ref) => {
    const pair = pairs.find((p) => p.number === ref.number);
    if (!pair) return { number: ref.number, to: ref.new?.number ?? null };
    const candidates = [...(pair.new ? [pair.new] : []), ...pair.suggestions];
    const chosen = candidates.find((c) => ticked.has(c.id));
    return { number: ref.number, to: chosen?.number ?? null };
  });
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `text` with each number of `changes` replaced by its new one, all at once (never 2.1 → 2.2 → 2.3). */
export function renumber(text: string, changes: Renumbering[]): string {
  const map = new Map(changes.filter((c) => c.to !== null && c.to !== c.number).map((c) => [c.number, c.to!]));
  if (!map.size) return text;
  // The longest first; never inside a longer number (2.1 in 12.1 or 2.1.3).
  const alternatives = [...map.keys()].sort((a, b) => b.length - a.length).map(escape).join('|');
  const pattern = new RegExp(`(?<![\\w.,:/-])(${alternatives})(?!\\.?\\d|\\w)`, 'g');
  return text.replace(pattern, (found) => map.get(found) ?? found);
}
