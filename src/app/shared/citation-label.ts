import { Pipe, PipeTransform } from '@angular/core';

/**
 * A citation's label as the API builds it: « {source} {edition}, {number} ». When the number
 * starts with the source's name itself (a national rule « FRBN 1 » in « FRBN 2026-2027 »),
 * the name would show twice: « FRBN 2026-2027, FRBN 1 » becomes « FRBN 1 (2026-2027) ».
 * Any other label is kept as is, among them the API's own form since wpia-api#42,
 * « FRBN 1 (2026-2027) »: its first « , » can only be in an interpretation's title.
 */
export function citationLabel(label: string): string {
  const comma = label.indexOf(', ');
  if (comma < 0 || label.slice(0, comma).includes('(')) return label;
  const head = label.slice(0, comma).split(' ');
  const tail = label.slice(comma + 2);
  const words = tail.split(' ');
  let same = 0;
  while (same < head.length - 1 && same < words.length - 1 && head[same] === words[same]) same++;
  if (!same) return label;
  // The number, then the interpretation's title if any: « FRBN 1 (title) ».
  const paren = tail.indexOf(' (');
  const number = paren < 0 ? tail : tail.slice(0, paren);
  const rest = paren < 0 ? '' : tail.slice(paren);
  return `${number} (${head.slice(same).join(' ')})${rest}`;
}

@Pipe({ name: 'citationLabel', standalone: true })
export class CitationLabelPipe implements PipeTransform {
  transform(label: string): string {
    return citationLabel(label);
  }
}
