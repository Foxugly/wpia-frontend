import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, signal } from '@angular/core';

export interface Bar {
  /** Row label, and the tooltip's title. */
  label: string;
  /** The column's short axis label (« 9 déc. »); defaults to `label`. */
  tick?: string;
  value: number;
  /** What the tooltip says (e.g. « $0.0108 · 2 questions »). */
  detail: string;
}

/** Before the first measure (and in tests, which have no layout). */
const WIDTH = 640;
const PLOT_H = 160;
const ROW_H = 22;
const LABEL_W = 180;

/**
 * One series of bars, in the site's accent (one hue: no legend, the title names it).
 * `columns`: vertical bars over days; `rows`: horizontal bars, label on the left.
 * Each bar shows its detail on hover or keyboard focus; the table below the chart
 * holds the same numbers.
 */
@Component({
  selector: 'app-bar-chart',
  standalone: true,
  template: `
    <figure class="chart">
      <figcaption>{{ caption() }}</figcaption>
      @if (layout() === 'columns') {
        <svg [attr.viewBox]="'0 0 ' + width() + ' ' + (plotH + 24)" [attr.width]="width()" [attr.height]="plotH + 24" role="img" [attr.aria-label]="caption()">
          <line class="axis" x1="0" [attr.x2]="width()" [attr.y1]="plotH" [attr.y2]="plotH" />
          @for (b of bars(); track $index; let i = $index) {
            <g class="hit" tabindex="0" (mouseenter)="show(i)" (focus)="show(i)" (mouseleave)="hide()" (blur)="hide()">
              <rect class="slot" [attr.x]="i * slot()" y="0" [attr.width]="slot()" [attr.height]="plotH" />
              <path class="bar" [attr.d]="column(i, b.value)" />
            </g>
          }
          @for (t of ticks(); track t.i) {
            <text class="tick" [attr.x]="t.x" [attr.y]="plotH + 16" text-anchor="middle">{{ t.label }}</text>
          }
        </svg>
      } @else {
        <svg [attr.viewBox]="'0 0 ' + width() + ' ' + bars().length * rowH" [attr.width]="width()" [attr.height]="bars().length * rowH" role="img" [attr.aria-label]="caption()">
          @for (b of bars(); track $index; let i = $index) {
            <g class="hit" tabindex="0" (mouseenter)="show(i)" (focus)="show(i)" (mouseleave)="hide()" (blur)="hide()">
              <rect class="slot" x="0" [attr.y]="i * rowH" [attr.width]="width()" [attr.height]="rowH" />
              <text class="row-label" [attr.x]="labelW() - 8" [attr.y]="i * rowH + 15" text-anchor="end">{{ short(b.label) }}</text>
              <path class="bar" [attr.d]="row(i, b.value)" />
            </g>
          }
        </svg>
      }
      @if (hovered(); as h) {
        <p class="tip" role="status"><strong>{{ h.label }}</strong> · {{ h.detail }}</p>
      } @else {
        <p class="tip tip--idle" aria-hidden="true">&nbsp;</p>
      }
    </figure>
  `,
  styles: `
    // A block: the ResizeObserver measures the real width (an inline host measures 0).
    :host { display: block; }
    .chart { margin: 0 0 1rem; }
    figcaption { margin-bottom: 0.35rem; font-weight: 600; }
    // Its own layer: grayscale text antialiasing, not colour-fringed subpixel text on the ticks.
    svg { display: block; max-width: 100%; overflow: visible; will-change: transform; }
    .axis { stroke: var(--border); stroke-width: 1; }
    .slot { fill: transparent; }
    .bar { fill: var(--accent-strong); }
    :host-context(.dark-mode) .bar { fill: var(--accent); }
    .hit { cursor: default; outline: none; }
    .hit:hover .slot, .hit:focus-visible .slot { fill: var(--accent-soft); opacity: 0.35; }
    .tick, .row-label { fill: var(--muted); font-size: 12px; }
    .tip { margin: 0.25rem 0 0; min-height: 1.4em; color: var(--ink-soft); font-size: 0.85rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BarChartComponent {
  readonly bars = input.required<Bar[]>();
  readonly caption = input.required<string>();
  readonly layout = input<'columns' | 'rows'>('columns');

  /** The chart is drawn at its real pixel width: text keeps its size on a phone, bars their height on a wide screen. */
  protected readonly width = signal(WIDTH);

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(([entry]) => {
        const w = Math.floor(entry.contentRect.width);
        if (w > 0) this.width.set(w);
      });
      observer.observe(host);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
  protected readonly plotH = PLOT_H;
  protected readonly rowH = ROW_H;
  /** The row labels' column: at most 180px, less than half a phone's width. */
  protected readonly labelW = computed(() => Math.min(LABEL_W, Math.floor(this.width() * 0.45)));
  private readonly index = signal<number | null>(null);

  protected readonly hovered = computed(() => {
    const i = this.index();
    return i === null ? null : (this.bars()[i] ?? null);
  });
  private readonly max = computed(() => Math.max(0, ...this.bars().map((b) => b.value)) || 1);
  protected readonly slot = computed(() => this.width() / Math.max(1, this.bars().length));
  /** At most ~8 day labels under the columns. */
  protected readonly ticks = computed(() => {
    // One day label per ~70px.
    const room = Math.max(2, Math.floor(this.width() / 70));
    const step = Math.max(1, Math.ceil(this.bars().length / room));
    return this.bars()
      // Whole pixels: a label at a fractional x renders blurred.
      .map((b, i) => ({ i, x: Math.round(i * this.slot() + this.slot() / 2), label: b.tick ?? b.label }))
      .filter((t) => t.i % step === 0);
  });

  protected show(i: number): void {
    this.index.set(i);
  }

  protected hide(): void {
    this.index.set(null);
  }

  protected short(label: string): string {
    // ~7px per character at 12px.
    const max = Math.max(8, Math.floor((this.labelW() - 8) / 7));
    return label.length > max ? `${label.slice(0, max - 1)}…` : label;
  }

  /** A column anchored on the axis, its top corners rounded (4px). */
  protected column(i: number, value: number): string {
    const gap = Math.min(2, this.slot() / 4);
    const w = Math.max(1, this.slot() - gap);
    const h = value > 0 ? Math.max(2, (value / this.max()) * PLOT_H) : 0;
    if (!h) return '';
    const x = i * this.slot() + gap / 2;
    const r = Math.min(4, w / 2, h);
    const y = PLOT_H - h;
    return `M${x},${PLOT_H}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${PLOT_H}Z`;
  }

  /** A row anchored on the label side, its end rounded (4px). */
  protected row(i: number, value: number): string {
    const room = this.width() - this.labelW();
    const w = value > 0 ? Math.max(2, (value / this.max()) * room) : 0;
    if (!w) return '';
    const h = ROW_H - 6;
    const y = i * ROW_H + 3;
    const r = Math.min(4, h / 2, w);
    const x = this.labelW();
    return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
  }
}
