import type { Citation } from '../../api';

export interface Segment {
  text: string;
  citation?: Citation;
}

/** Split an answer on its `[n]` marks; a mark without its citation stays plain text. */
export function segments(text: string, citations: readonly Citation[]): Segment[] {
  const byPosition = new Map(citations.map((c) => [c.position, c]));
  return text
    .split(/(\[[0-9]+\])/)
    .filter((part) => part !== '')
    .map((part) => {
      const mark = /^\[([0-9]+)\]$/.exec(part);
      const citation = mark ? byPosition.get(Number(mark[1])) : undefined;
      return citation ? { text: part, citation } : { text: part };
    });
}
