import type { Citation } from '../../api';
import { citationLabel } from '../../shared/citation-label';

/** An answer as plain text, followed by the articles it cites. */
export function copyText(text: string, citations: readonly Citation[], sources: string): string {
  const cited = [...citations]
    .filter((c) => text.includes(`[${c.position}]`))
    .sort((a, b) => a.position - b.position)
    .map((c) => `[${c.position}] ${citationLabel(c.label)}`);
  const plain = text.replaceAll('**', '').trim();
  return cited.length ? `${plain}\n\n${sources}\n${cited.join('\n')}` : plain;
}
