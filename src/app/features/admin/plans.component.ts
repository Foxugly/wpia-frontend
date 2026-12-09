import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';

import { AdminService, Plan } from '../../api';
import { AdminPage } from './admin-page';

/** « 12 » → 12, « » → null (unlimited). */
export const dailyLimit = (text: string): number | null => (text.trim() === '' ? null : Math.max(0, Math.floor(Number(text))));

/** `/admin/plans`: the kinds of account and their questions per day. */
@Component({
  selector: 'app-admin-plans',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, ButtonModule, InputTextModule, MessageModule],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    <form class="admin-form" (ngSubmit)="submit()">
      <h2>{{ (editing() ? 'common.edit' : 'common.add') | transloco }}</h2>
      <label for="p-name">{{ 'admin.plans.name' | transloco }}</label>
      <input pInputText id="p-name" name="name" required maxlength="60" [(ngModel)]="name" />
      <label for="p-daily">{{ 'admin.plans.daily' | transloco }}</label>
      <input pInputText id="p-daily" name="daily" type="number" min="0" [(ngModel)]="daily" [placeholder]="'admin.plans.unlimited' | transloco" />
      <div class="admin-row">
        <p-button type="submit" icon="pi pi-check" [label]="'common.save' | transloco" [loading]="busy()" />
        @if (editing()) { <p-button severity="secondary" [text]="true" [label]="'common.cancel' | transloco" (onClick)="edit(null)" /> }
      </div>
    </form>
    <p class="muted">{{ 'admin.plans.help' | transloco }}</p>
    <div class="admin-table">
      <table>
        <thead>
          <tr><th>{{ 'admin.plans.name' | transloco }}</th><th>{{ 'admin.plans.daily' | transloco }}</th><th>{{ 'admin.plans.accounts' | transloco }}</th><th></th></tr>
        </thead>
        <tbody>
          @for (p of plans(); track p.id) {
            <tr>
              <td><strong>{{ p.name }}</strong> @if (p.is_default) { <span class="muted">({{ 'admin.plans.default' | transloco }})</span> }</td>
              <td>{{ p.daily_questions ?? ('admin.plans.unlimited' | transloco) }}</td>
              <td>{{ p.users }}</td>
              <td class="admin-row">
                @if (!p.is_default) {
                  <p-button class="make-default" size="small" severity="secondary" [text]="true" [label]="'admin.plans.make_default' | transloco" (onClick)="makeDefault(p)" />
                }
                <p-button size="small" severity="secondary" [text]="true" icon="pi pi-pencil" [ariaLabel]="'common.edit' | transloco" (onClick)="edit(p)" />
                @if (!p.is_default) {
                  <p-button size="small" severity="danger" [text]="true" icon="pi pi-trash" [ariaLabel]="'common.delete' | transloco" (onClick)="remove(p)" />
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styleUrl: './admin.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlansComponent extends AdminPage {
  private readonly api = inject(AdminService);
  protected readonly plans = signal<Plan[]>([]);
  protected readonly editing = signal<Plan | null>(null);
  protected name = '';
  protected daily = '';

  constructor() {
    super();
    this.fetch();
  }

  protected edit(p: Plan | null): void {
    this.editing.set(p);
    this.name = p?.name ?? '';
    this.daily = p?.daily_questions == null ? '' : String(p.daily_questions);
  }

  protected submit(): void {
    const body = { name: this.name.trim(), daily_questions: dailyLimit(String(this.daily ?? '')) };
    if (!body.name) return;
    const id = this.editing()?.id;
    const call = id
      ? this.api.adminPlansPartialUpdate({ id, patchedPlan: body })
      : this.api.adminPlansCreate({ plan: body as Plan });
    this.save(call, () => {
      this.edit(null);
      this.fetch();
    });
  }

  protected makeDefault(p: Plan): void {
    this.save(this.api.adminPlansPartialUpdate({ id: p.id, patchedPlan: { is_default: true } }), () => this.fetch());
  }

  protected remove(p: Plan): void {
    this.confirmDelete(p.name, () => this.save(this.api.adminPlansDestroy({ id: p.id }), () => this.fetch(), false));
  }

  private fetch(): void {
    this.load(this.api.adminPlansList(), (list) => this.plans.set(list));
  }
}
