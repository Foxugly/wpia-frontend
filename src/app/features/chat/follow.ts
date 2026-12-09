/** Room below the end of the conversation still read as « at the bottom » (px). */
export const SLACK = 96;

/** What the browser tells about the visible part of the page. */
export interface Viewport {
  innerHeight: number;
  visualViewport?: { height: number; offsetTop: number } | null;
}

/**
 * The height the on-screen keyboard hides at the bottom of the layout viewport.
 * Zero where the browser shrinks the page itself (Android with
 * `interactive-widget=resizes-content`); iOS keeps the page and only shrinks
 * the visual viewport.
 */
export function keyboardInset(view: Viewport): number {
  const vv = view.visualViewport;
  if (!vv) return 0;
  return Math.max(0, Math.round(view.innerHeight - vv.height - vv.offsetTop));
}

/**
 * Whether the reader sees the end of the conversation: the streaming answer is
 * then followed; otherwise it is left where it is and a « ↓ » button is offered.
 *
 * @param endBottom where the end of the conversation is, relative to the top
 *   of the layout viewport (`getBoundingClientRect().bottom`)
 */
export function atBottom(endBottom: number, view: Viewport, slack = SLACK): boolean {
  return endBottom <= view.innerHeight - keyboardInset(view) + slack;
}
