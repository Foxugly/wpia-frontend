import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { MessageModule } from '@openng/optimus-ui/message';
import { SelectButtonModule } from '@openng/optimus-ui/selectbutton';
import { TabsModule } from '@openng/optimus-ui/tabs';
import { TooltipModule } from '@openng/optimus-ui/tooltip';

import { AdminService, QuestionCost, UsageAccount, UsageStats } from '../../api';
import { LocalDatePipe, formatLocalDate } from '../../core/i18n/local-date';
import { AdminPage } from './admin-page';
import { Bar, BarChartComponent } from './bar-chart.component';

/** « 0.01080000 » → « $0.0108 »: at least 2 decimals, at most 4. */
export const usd = (cost: string | null | undefined): string => {
  if (cost == null) return '—';
  const n = Number(cost);
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
};

const PERIODS = [7, 30, 90, 365];
const TOP = 10;
type Tab = 'day' | 'user' | 'model' | 'question';

/** « 2026-12-09 » of a local date. */
const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** `/admin/costs`: tokens and dollars (list prices) per day, account, model and question. */
@Component({
  selector: 'app-admin-costs',
  standalone: true,
  imports: [NgTemplateOutlet, FormsModule, LocalDatePipe, TranslocoPipe, ButtonModule, MessageModule, SelectButtonModule, TabsModule, TooltipModule, BarChartComponent],
  templateUrl: './costs.component.html',
  styleUrls: ['./admin.scss', './costs.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CostsComponent extends AdminPage {
  private readonly api = inject(AdminService);
  private readonly words = inject(TranslocoService);
  protected readonly usd = usd;
  protected readonly n = (value: number): string => value.toLocaleString();
  /** The day labels are re-written when the UI language changes. */
  private readonly lang = toSignal(this.words.langChanges$, { initialValue: this.words.getActiveLang() });
  protected readonly periods = PERIODS.map((n) => ({ value: n, label: String(n) }));

  protected days = 30;
  protected readonly tab = signal<Tab>('day');
  protected readonly stats = signal<UsageStats | null>(null);
  protected readonly questions = signal<QuestionCost[]>([]);
  protected readonly count = signal(0);
  /** The questions tab shows only this account's questions. */
  protected readonly account = signal<{ user: number; email: string } | null>(null);
  /** The account row reached from one of its questions. */
  protected readonly focus = signal<number | null>(null);
  private page = 0;

  /** Every day of the period, a day without a call at 0. */
  protected readonly dayBars = computed<Bar[]>(() => {
    const s = this.stats();
    if (!s) return [];
    const byDay = new Map(s.by_day.map((d) => [d.day, d]));
    const out: Bar[] = [];
    const end = iso(new Date());
    for (const d = new Date(`${s.since}T12:00:00`); iso(d) <= end; d.setDate(d.getDate() + 1)) {
      const row = byDay.get(iso(d));
      out.push({
        label: formatLocalDate(iso(d), this.lang(), 'date'),
        tick: formatLocalDate(iso(d), this.lang(), 'day'),
        value: Number(row?.cost ?? 0),
        detail: `${usd(row?.cost ?? '0')} · ${this.words.translate('admin.costs.n_questions', { n: row?.questions ?? 0 })}`,
      });
    }
    return out;
  });

  protected readonly userBars = computed<Bar[]>(() =>
    [...(this.stats()?.by_user ?? [])]
      .sort((a, b) => Number(b.cost ?? 0) - Number(a.cost ?? 0))
      .slice(0, TOP)
      .map((u) => ({
        label: u.email,
        value: Number(u.cost ?? 0),
        detail: `${usd(u.cost)} · ${this.words.translate('admin.costs.n_questions', { n: u.questions })}`,
      })),
  );

  protected readonly modelBars = computed<Bar[]>(() =>
    (this.stats()?.by_model ?? []).map((m) => ({
      label: `${m.kind} · ${m.model}`,
      value: Number(m.cost ?? 0),
      detail: `${usd(m.cost)} · ${this.words.translate('admin.costs.n_calls', { n: m.calls })}`,
    })),
  );

  constructor() {
    super();
    this.refresh();
  }

  protected period(days: number): void {
    this.days = days;
    this.refresh();
  }

  protected openTab(value: string | number | undefined): void {
    this.tab.set(value as Tab);
  }

  /** From an account to its questions. */
  protected questionsOf(u: UsageAccount): void {
    this.account.set({ user: u.user, email: u.email });
    this.tab.set('question');
    this.fetchQuestions(true);
  }

  /** From a question to its account's line. */
  protected accountOf(q: QuestionCost): void {
    this.focus.set(q.user);
    this.tab.set('user');
  }

  protected allAccounts(): void {
    this.account.set(null);
    this.fetchQuestions(true);
  }

  protected perQuestion(cost: string | null | undefined, questions: number): string {
    return cost == null || !questions ? '—' : usd(String(Number(cost) / questions));
  }

  protected more(): void {
    this.fetchQuestions(false);
  }

  private refresh(): void {
    this.load(this.api.adminUsageRetrieve({ days: this.days }), (s) => this.stats.set(s));
    this.fetchQuestions(true);
  }

  private fetchQuestions(reset: boolean): void {
    if (reset) {
      this.page = 0;
      this.questions.set([]);
    }
    this.page += 1;
    const user = this.account()?.user;
    this.load(this.api.adminUsageQuestionsList({ page: this.page, days: this.days, ...(user ? { user } : {}) }), (p) => {
      this.questions.update((rows) => [...rows, ...p.results]);
      this.count.set(p.count);
    });
  }
}
