import type { Citation } from '../../api';

export interface Segment {
  text: string;
  citation?: Citation;
  strong?: boolean;
}

/** Split an answer on its `[n]` marks and its `**bold**` pairs. A mark without its
 * citation, and a `**` without its pair, stay as written. */
export function segments(text: string, citations: readonly Citation[]): Segment[] {
  const byPosition = new Map(citations.map((c) => [c.position, c]));
  const parts = text.split(/(\[[0-9]+\]|\*\*)/).filter((part) => part !== '');
  let pairs = Math.floor(parts.filter((part) => part === '**').length / 2) * 2;
  let strong = false;
  const out: Segment[] = [];
  for (const part of parts) {
    if (part === '**' && pairs > 0) {
      pairs--;
      strong = !strong;
      continue;
    }
    const mark = /^\[([0-9]+)\]$/.exec(part);
    const citation = mark ? byPosition.get(Number(mark[1])) : undefined;
    const segment: Segment = citation ? { text: part, citation } : { text: part };
    if (strong) segment.strong = true;
    out.push(segment);
  }
  return out;
}
