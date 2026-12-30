import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { NgTemplateOutlet } from '@angular/common';
import { ConfirmationService } from '@openng/optimus-ui/api';
import { ButtonModule } from '@openng/optimus-ui/button';
import { DrawerModule } from '@openng/optimus-ui/drawer';
import { MessageModule } from '@openng/optimus-ui/message';
import { TextareaModule } from '@openng/optimus-ui/textarea';
import { TooltipModule } from '@openng/optimus-ui/tooltip';
import { Subscription } from 'rxjs';

import { Citation, Conversation, ConversationsService, FeedbackService, Message, RoleEnum, Usage, UsageService } from '../../api';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { CitationLabelPipe } from '../../shared/citation-label';
import { LocalDatePipe } from '../../core/i18n/local-date';
import { apiErrorKey } from '../../shared/errors/api-errors';
import { AskStream } from './ask-stream';
import { atBottom, keyboardInset } from './follow';
import { ChatExamplesComponent } from './chat-examples.component';
import { copyText } from './copy-text';
import { segments } from './segments';

const PANEL_KEY = 'chat.history';
/** Below this width the side panel leaves no room: the drawer replaces it (see the SCSS). */
const isNarrow = (): boolean => window.matchMedia?.('(max-width: 900px)').matches ?? false;
function readPanel(): boolean {
  try {
    return localStorage.getItem(PANEL_KEY) === 'shown';
  } catch {
    return false;
  }
}

type Shown = Pick<Message, 'role' | 'text' | 'covered' | 'citations' | 'reported'> & { id: number | null };

/** `/chat?c=<conversation>`: ask, read the sources, find old questions again. */
@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [LocalDatePipe, NgTemplateOutlet, FormsModule, RouterLink, TranslocoPipe, ButtonModule, DrawerModule, MessageModule, TextareaModule, TooltipModule, EmptyStateComponent, PageHeaderComponent, CitationLabelPipe, ChatExamplesComponent],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The height the on-screen keyboard hides (iOS): the question box stays above it.
  host: { '[style.--kb.px]': 'keyboard()', '(document:click)': 'outside($event)' },
})
export class ChatComponent {
  private readonly stream = inject(AskStream);
  private readonly conversationsApi = inject(ConversationsService);
  private readonly feedbackApi = inject(FeedbackService);
  private readonly usageApi = inject(UsageService);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmationService);
  private readonly i18n = inject(TranslocoService);
  private readonly bottom = viewChild<ElementRef<HTMLElement>>('bottom');

  /** `?c=`: the conversation to show; none = a new one. */
  readonly c = input<string>();

  protected readonly maxQuestion = 1000;
  protected readonly segments = segments;
  protected readonly assistant = RoleEnum.Assistant;
  protected readonly history = signal<Conversation[]>([]);
  protected readonly messages = signal<Shown[]>([]);
  protected readonly busy = signal(false);
  protected readonly loading = signal(false);
  protected readonly errorKey = signal<string | null>(null);
  /** The opened mark (its place in the text), with the message it belongs to. */
  protected readonly opened = signal<{ message: Shown; mark: number; pinned: boolean } | null>(null);
  /** The answer just copied, for its « Copied » label. */
  protected readonly copied = signal<number | null>(null);
  /** The reader stopped the answer: nothing of it is kept. */
  protected readonly stopped = signal(false);
  protected readonly reporting = signal<number | null>(null);
  protected readonly current = signal<number | null>(null);
  protected readonly question = signal('');
  /** Questions left today under the account's plan; null until known. */
  protected readonly usage = signal<Usage | null>(null);
  protected comment = '';
  /** The reader sees the end of the conversation: the answer is followed. */
  protected readonly following = signal(true);
  /** The reader scrolled up while there is something below: offer « ↓ ». */
  protected readonly jump = computed(() => !this.following() && this.messages().length > 0);
  protected readonly keyboard = signal(0);
  /** Small screens: the conversations are in a drawer. */
  protected readonly drawer = signal(false);
  /** Wide screens: the conversations are a panel on the left, hidden until shown, kept as the reader left it. */
  protected readonly panel = signal(readPanel());
  protected readonly narrow = signal(isNarrow());
  /** What the top-left button shows or hides is open. */
  protected readonly expanded = computed(() => (this.narrow() ? this.drawer() : this.panel()));

  /** The answer being read, or the conversation being loaded. */
  private running?: Subscription;

  constructor() {
    this.loadHistory();
    this.loadUsage();
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.running?.unsubscribe());
    afterNextRender(() => {
      const view = window.visualViewport;
      const measure = () => this.measure();
      const options = { passive: true };
      window.addEventListener('scroll', measure, options);
      window.addEventListener('resize', measure, options);
      view?.addEventListener('resize', measure, options);
      view?.addEventListener('scroll', measure, options);
      destroyRef.onDestroy(() => {
        window.removeEventListener('scroll', measure);
        window.removeEventListener('resize', measure);
        view?.removeEventListener('resize', measure);
        view?.removeEventListener('scroll', measure);
      });
      measure();
    });
    effect(() => {
      const id = Number(this.c()) || null;
      untracked(() => {
        if (id !== this.current()) this.open(id);
      });
    });
  }

  protected send(): void {
    const question = this.question().trim();
    if (!question || this.busy() || this.loading()) return;
    this.running?.unsubscribe();
    this.question.set('');
    this.errorKey.set(null);
    this.stopped.set(false);
    this.busy.set(true);
    const common = { id: null, covered: null, citations: [], reported: false };
    this.messages.update((list) => [
      ...list,
      { ...common, role: RoleEnum.User, text: question },
      { ...common, role: RoleEnum.Assistant, text: '' },
    ]);
    this.toEnd();
    this.running = this.stream.ask(question, this.current()).subscribe({
      next: (event) => {
        if (event.kind === 'start') this.started(event.conversation);
        else if (event.kind === 'delta') {
          this.replaceLast((m) => ({ ...m, text: m.text + event.text }));
          this.follow();
        } else if (event.kind === 'done') {
          this.replaceLast(() => event.message);
          this.follow();
          this.busy.set(false);
          this.loadHistory();
          this.loadUsage();
        } else this.failed(question, new HttpErrorResponse({ status: 502, error: { code: event.code } }));
      },
      error: (err: unknown) => this.failed(question, err),
    });
  }

  /** An example of the empty page. */
  protected ask(question: string): void {
    this.question.set(question);
    this.send();
  }

  /** The API forgets a question whose reader left: it goes back to the box, as after a failure. */
  protected stop(): void {
    const question = this.messages().at(-2)?.text;
    if (!this.busy() || question === undefined) return;
    this.running?.unsubscribe();
    this.takeBack(question);
    this.stopped.set(true);
  }

  protected copy(message: Shown): void {
    const text = copyText(message.text, message.citations, this.i18n.translate('chat.sources'));
    navigator.clipboard.writeText(text).then(
      () => {
        this.copied.set(message.id);
        setTimeout(() => this.copied.update((id) => (id === message.id ? null : id)), 2000);
      },
      () => this.errorKey.set('chat.copy_failed'),
    );
  }

  protected onEnter(event: Event): void {
    const key = event as KeyboardEvent;
    if (key.shiftKey || key.isComposing) return;
    event.preventDefault();
    this.send();
  }

  protected toggleHistory(): void {
    this.narrow.set(isNarrow());
    if (this.narrow()) {
      this.drawer.update((open) => !open);
      return;
    }
    const shown = !this.panel();
    this.panel.set(shown);
    try {
      localStorage.setItem(PANEL_KEY, shown ? 'shown' : 'hidden');
    } catch {
      // localStorage unavailable (private mode): the choice lasts this visit.
    }
  }

  protected newQuestion(): void {
    if (this.c()) void this.router.navigate(['/chat']);
    else this.open(null);
  }

  protected remove(conversation: Conversation): void {
    this.confirm.confirm({
      header: conversation.title,
      message: this.i18n.translate('chat.delete_confirm'),
      acceptLabel: this.i18n.translate('common.delete'),
      rejectLabel: this.i18n.translate('common.cancel'),
      accept: () =>
        this.conversationsApi.conversationsDestroy({ id: conversation.id }).subscribe({
          next: () => {
            this.history.update((list) => list.filter((c) => c.id !== conversation.id));
            if (this.current() === conversation.id) this.newQuestion();
          },
          error: (err: unknown) => this.errorKey.set(apiErrorKey(err)),
        }),
    });
  }

  /** The « ↓ » button, and a new question: to the end of the conversation. */
  protected toEnd(): void {
    this.following.set(true);
    this.scroll();
  }

  protected isOpen(message: Shown, mark: number): boolean {
    const o = this.opened();
    return o?.message === message && o.mark === mark;
  }

  // A mark is its place in the text: an article cited twice has two marks.
  /** Keyboard focus, or a mouse over the mark: shown until it leaves. */
  protected show(message: Shown, mark: number): void {
    if (!this.isOpen(message, mark)) this.opened.set({ message, mark, pinned: false });
  }

  /** A click or a tap: stays open until clicked again, Escape, or another mark. */
  protected toggle(message: Shown, mark: number): void {
    this.opened.update((o) => (o?.message === message && o.mark === mark && o.pinned ? null : { message, mark, pinned: true }));
  }

  /** Touch has no hover: a tap is a click. */
  protected hover(event: PointerEvent, message: Shown, mark: number): void {
    if (event.pointerType === 'mouse') this.show(message, mark);
  }

  protected leave(event: PointerEvent, message: Shown, mark: number): void {
    const o = this.opened();
    if (event.pointerType === 'mouse' && this.isOpen(message, mark) && !o?.pinned) this.opened.set(null);
  }

  /** Tabbing past the popover closes it. */
  protected blurred(event: FocusEvent, message: Shown, mark: number): void {
    const wrap = event.currentTarget as HTMLElement;
    if (wrap.contains(event.relatedTarget as Node | null)) return;
    if (this.isOpen(message, mark)) this.opened.set(null);
  }

  protected close(event: Event): void {
    if (!this.opened()) return;
    // Back to the mark first: its focus would open the popover again.
    ((event.currentTarget as HTMLElement).querySelector('.cite') as HTMLElement | null)?.focus();
    this.opened.set(null);
  }

  /** A tap elsewhere closes the popover. */
  protected outside(event: Event): void {
    if (this.opened() && !(event.target as Element | null)?.closest?.('.cite-wrap')) this.opened.set(null);
  }

  /** What the article page highlights: the cited article, or interpretation. */
  protected highlight(citation: Citation): Record<string, number> {
    if (citation.interpretation) return { hli: citation.interpretation };
    return citation.article ? { hl: citation.article } : {};
  }

  protected startReport(id: number): void {
    this.comment = '';
    this.reporting.set(id);
  }

  protected report(id: number): void {
    this.feedbackApi.feedback({ feedback: { message: id, comment: this.comment.trim() } }).subscribe({
      next: () => {
        this.reporting.set(null);
        this.messages.update((list) => list.map((m) => (m.id === id ? { ...m, reported: true } : m)));
      },
      error: (err: unknown) => this.errorKey.set(apiErrorKey(err)),
    });
  }

  private open(id: number | null): void {
    this.running?.unsubscribe();
    this.busy.set(false);
    this.errorKey.set(null);
    this.stopped.set(false);
    this.opened.set(null);
    this.reporting.set(null);
    this.messages.set([]);
    this.current.set(id);
    this.loading.set(id !== null);
    if (id === null) return;
    this.running = this.conversationsApi.conversationsRetrieve({ id }).subscribe({
      next: (conversation) => {
        this.loading.set(false);
        this.messages.set(conversation.messages);
        this.toEnd();
      },
      error: (err: unknown) => {
        this.loading.set(false);
        if (!(err instanceof HttpErrorResponse) || err.status !== 404) return this.errorKey.set(apiErrorKey(err));
        // Deleted, or left before its first answer.
        this.current.set(null);
        void this.router.navigate(['/chat'], { replaceUrl: true });
      },
    });
  }

  private started(id: number): void {
    if (this.current() === id) return;
    this.current.set(id);
    void this.router.navigate(['/chat'], { queryParams: { c: id }, replaceUrl: true });
  }

  /** The question goes back to the box. */
  private failed(question: string, err: unknown): void {
    this.errorKey.set(apiErrorKey(err));
    this.takeBack(question);
  }

  private takeBack(question: string): void {
    this.busy.set(false);
    this.messages.update((list) => list.slice(0, -2));
    this.question.update((typed) => typed || question);
    this.loadUsage();
    if (this.messages().length) return;
    // The API deletes a conversation left without an answer: start a new one.
    this.current.set(null);
    void this.router.navigate(['/chat'], { replaceUrl: true });
  }

  private replaceLast(change: (m: Shown) => Shown): void {
    this.messages.update((list) => [...list.slice(0, -1), change(list[list.length - 1])]);
  }

  /** The history is an extra: the page works without it. */
  private loadHistory(): void {
    this.conversationsApi.conversationsList({ pageSize: 100 }).subscribe({
      next: (page) => this.history.set(page.results),
      error: () => undefined,
    });
  }

  /** The counter is an extra too. */
  private loadUsage(): void {
    this.usageApi.usage().subscribe({ next: (u) => this.usage.set(u), error: () => undefined });
  }

  /** The answer grew: keep its end in sight, unless the reader went up to read. */
  private follow(): void {
    if (this.following()) this.scroll();
  }

  private scroll(): void {
    setTimeout(() => this.bottom()?.nativeElement.scrollIntoView?.({ block: 'nearest' }));
  }

  /** Where the reader is, and what the keyboard hides. */
  private measure(): void {
    this.keyboard.set(keyboardInset(window));
    this.narrow.set(isNarrow());
    const end = this.bottom()?.nativeElement;
    if (end) this.following.set(atBottom(end.getBoundingClientRect().bottom, window));
  }
}
