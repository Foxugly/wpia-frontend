import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { MessageModule } from '@openng/optimus-ui/message';

import { AdminService, QuestionCost, UsageStats } from '../../api';
import { AdminPage } from './admin-page';

/** « 0.01080000 » → « $0.0108 »: at least 2 decimals, at most 4. */
export const usd = (cost: string | null | undefined): string => {
  if (cost == null) return '—';
  const n = Number(cost);
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
};

const PERIODS = [7, 30, 90, 365];

/** `/admin/costs`: tokens and dollars (list prices) per day, account, model and question. */
@Component({
  selector: 'app-admin-costs',
  standalone: true,
  imports: [TranslocoPipe, ButtonModule, MessageModule],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    <div class="admin-row">
      @for (d of periods; track d) {
        <p-button [class]="'days-' + d" size="small" [severity]="d === days() ? 'primary' : 'secondary'" [outlined]="d !== days()" [label]="'admin.costs.days' | transloco: { n: d }" (onClick)="period(d)" />
      }
    </div>
    <p class="muted">{{ 'admin.costs.help' | transloco }}</p>
    @if (stats(); as s) {
      <div class="admin-table">
        <table>
          <thead>
            <tr><th>{{ 'admin.costs.questions' | transloco }}</th><th>{{ 'admin.costs.input' | transloco }}</th><th>{{ 'admin.costs.output' | transloco }}</th><th>{{ 'admin.costs.cache' | transloco }}</th><th>{{ 'admin.costs.cost' | transloco }}</th><th>{{ 'admin.costs.per_question' | transloco }}</th></tr>
          </thead>
          <tbody>
            <tr class="totals">
              <td><strong>{{ s.totals.questions }}</strong></td><td>{{ s.totals.input_tokens }}</td><td>{{ s.totals.output_tokens }}</td>
              <td>{{ s.totals.cache_read_tokens + s.totals.cache_write_tokens }}</td><td><strong>{{ usd(s.totals.cost) }}</strong></td><td>{{ perQuestion(s.totals.cost, s.totals.questions) }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>{{ 'admin.costs.by_day' | transloco }}</h2>
      <div class="admin-table">
        <table>
          <thead><tr><th>{{ 'admin.costs.day' | transloco }}</th><th>{{ 'admin.costs.questions' | transloco }}</th><th>{{ 'admin.costs.input' | transloco }}</th><th>{{ 'admin.costs.output' | transloco }}</th><th>{{ 'admin.costs.cost' | transloco }}</th></tr></thead>
          <tbody>
            @for (r of s.by_day; track r.day) {
              <tr><td>{{ r.day }}</td><td>{{ r.questions }}</td><td>{{ r.input_tokens }}</td><td>{{ r.output_tokens }}</td><td>{{ usd(r.cost) }}</td></tr>
            }
          </tbody>
        </table>
      </div>

      <h2>{{ 'admin.costs.by_user' | transloco }}</h2>
      <div class="admin-table">
        <table>
          <thead><tr><th>{{ 'admin.costs.account' | transloco }}</th><th>{{ 'admin.costs.questions' | transloco }}</th><th>{{ 'admin.costs.input' | transloco }}</th><th>{{ 'admin.costs.output' | transloco }}</th><th>{{ 'admin.costs.cost' | transloco }}</th></tr></thead>
          <tbody>
            @for (r of s.by_user; track $index) {
              <tr><td>{{ r.email ?? ('admin.costs.deleted' | transloco) }}</td><td>{{ r.questions }}</td><td>{{ r.input_tokens }}</td><td>{{ r.output_tokens }}</td><td>{{ usd(r.cost) }}</td></tr>
            }
          </tbody>
        </table>
      </div>

      <h2>{{ 'admin.costs.by_model' | transloco }}</h2>
      <div class="admin-table">
        <table>
          <thead><tr><th>{{ 'admin.costs.kind' | transloco }}</th><th>{{ 'admin.costs.model' | transloco }}</th><th>{{ 'admin.costs.calls' | transloco }}</th><th>{{ 'admin.costs.input' | transloco }}</th><th>{{ 'admin.costs.output' | transloco }}</th><th>{{ 'admin.costs.cost' | transloco }}</th></tr></thead>
          <tbody>
            @for (r of s.by_model; track $index) {
              <tr><td>{{ r.kind }}</td><td>{{ r.model }}</td><td>{{ r.calls }}</td><td>{{ r.input_tokens }}</td><td>{{ r.output_tokens }}</td><td>{{ usd(r.cost) }}</td></tr>
            }
          </tbody>
        </table>
      </div>
    }

    <h2>{{ 'admin.costs.recent' | transloco }}</h2>
    <div class="admin-table">
      <table>
        <thead><tr><th>{{ 'admin.costs.date' | transloco }}</th><th>{{ 'admin.costs.account' | transloco }}</th><th>{{ 'admin.costs.question' | transloco }}</th><th>{{ 'admin.costs.input' | transloco }}</th><th>{{ 'admin.costs.output' | transloco }}</th><th>{{ 'admin.costs.cost' | transloco }}</th></tr></thead>
        <tbody>
          @for (q of questions(); track q.id) {
            <tr><td>{{ q.created_at.slice(0, 16).replace('T', ' ') }}</td><td>{{ q.email ?? ('admin.costs.deleted' | transloco) }}</td><td>{{ q.text }}</td><td>{{ q.input_tokens }}</td><td>{{ q.output_tokens }}</td><td>{{ usd(q.cost) }}</td></tr>
          }
        </tbody>
      </table>
    </div>
    @if (questions().length < count()) { <p-button severity="secondary" [label]="'admin.more' | transloco" (onClick)="more()" /> }
  `,
  styleUrl: './admin.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CostsComponent extends AdminPage {
  private readonly api = inject(AdminService);
  protected readonly periods = PERIODS;
  protected readonly usd = usd;
  protected readonly days = signal(30);
  protected readonly stats = signal<UsageStats | null>(null);
  protected readonly questions = signal<QuestionCost[]>([]);
  protected readonly count = signal(0);
  private page = 0;

  constructor() {
    super();
    this.fetchStats();
    this.more();
  }

  protected period(days: number): void {
    this.days.set(days);
    this.fetchStats();
  }

  protected perQuestion(cost: string | null | undefined, questions: number): string {
    return cost == null || !questions ? '—' : usd(String(Number(cost) / questions));
  }

  protected more(): void {
    this.page += 1;
    this.load(this.api.adminUsageQuestionsList({ page: this.page }), (p) => {
      this.questions.update((rows) => [...rows, ...p.results]);
      this.count.set(p.count);
    });
  }

  private fetchStats(): void {
    this.load(this.api.adminUsageRetrieve({ days: this.days() }), (s) => this.stats.set(s));
  }
}
