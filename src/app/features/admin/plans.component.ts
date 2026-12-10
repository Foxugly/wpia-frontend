import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { DialogModule } from '@openng/optimus-ui/dialog';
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
  imports: [FormsModule, TranslocoPipe, ButtonModule, DialogModule, InputTextModule, MessageModule],
  template: `
    @if (!open() && errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    <div class="admin-toolbar">
      <div class="admin-filters">
        <input pInputText class="filter" type="search" [ngModel]="filter()" (ngModelChange)="filter.set($event)" [placeholder]="'admin.filter' | transloco" [attr.aria-label]="'admin.filter' | transloco" />
      </div>
      <p-button class="add" icon="pi pi-plus" [label]="'common.add' | transloco" (onClick)="edit(null)" />
    </div>
    <p class="muted">{{ 'admin.plans.help' | transloco }}</p>
    <div class="admin-table">
      <table>
        <thead>
          <tr><th>{{ 'admin.plans.name' | transloco }}</th><th>{{ 'admin.plans.daily' | transloco }}</th><th>{{ 'admin.plans.accounts' | transloco }}</th><th class="actions"></th></tr>
        </thead>
        <tbody>
          @for (p of shown(); track p.id) {
            <tr>
              <td><strong>{{ p.name }}</strong> @if (p.is_default) { <span class="muted">({{ 'admin.plans.default' | transloco }})</span> }</td>
              <td>{{ p.daily_questions ?? ('admin.plans.unlimited' | transloco) }}</td>
              <td>{{ p.users }}</td>
              <td class="admin-row actions">
                @if (!p.is_default) {
                  <p-button class="make-default" size="small" severity="secondary" [text]="true" [label]="'admin.plans.make_default' | transloco" (onClick)="makeDefault(p)" />
                }
                <p-button class="edit" size="small" severity="secondary" [text]="true" icon="pi pi-pencil" [ariaLabel]="'common.edit' | transloco" (onClick)="edit(p)" />
                @if (!p.is_default) {
                  <p-button class="delete" size="small" severity="danger" [text]="true" icon="pi pi-trash" [ariaLabel]="'common.delete' | transloco" (onClick)="remove(p)" />
                }
              </td>
            </tr>
          } @empty {
            <tr><td colspan="4" class="muted">{{ 'admin.empty' | transloco }}</td></tr>
          }
        </tbody>
      </table>
    </div>

    <p-dialog [visible]="open()" (visibleChange)="open.set($event)" [modal]="true" [header]="(editing() ? 'admin.plans.edit' : 'admin.plans.new') | transloco" [style]="{ width: 'min(32rem, 95vw)' }">
      <!-- Gone as soon as closed, not after the dialog's closing animation. -->
      @if (open()) {
        <form class="dialog-form plan-form" (ngSubmit)="submit()">
          @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
          <label for="p-name">{{ 'admin.plans.name' | transloco }}</label>
          <input pInputText id="p-name" name="name" required maxlength="60" [(ngModel)]="name" />
          <label for="p-daily">{{ 'admin.plans.daily' | transloco }}</label>
          <input pInputText id="p-daily" name="daily" type="number" min="0" [(ngModel)]="daily" [placeholder]="'admin.plans.unlimited' | transloco" />
          <div class="dialog-actions">
            <p-button severity="secondary" [text]="true" [label]="'common.cancel' | transloco" (onClick)="open.set(false)" />
            <p-button type="submit" icon="pi pi-check" [label]="'common.save' | transloco" [loading]="busy()" />
          </div>
        </form>
      }
    </p-dialog>
  `,
  styleUrl: './admin.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlansComponent extends AdminPage {
  private readonly api = inject(AdminService);
  protected readonly plans = signal<Plan[]>([]);
  protected readonly filter = signal('');
  protected readonly shown = computed(() => {
    const q = this.filter().trim().toLowerCase();
    return q ? this.plans().filter((p) => p.name.toLowerCase().includes(q)) : this.plans();
  });
  protected readonly open = signal(false);
  protected readonly editing = signal<Plan | null>(null);
  protected name = '';
  protected daily = '';

  constructor() {
    super();
    this.fetch();
  }

  /** Opens the dialog: empty to add, filled to edit. */
  protected edit(p: Plan | null): void {
    this.editing.set(p);
    this.name = p?.name ?? '';
    this.daily = p?.daily_questions == null ? '' : String(p.daily_questions);
    this.errorKey.set(null);
    this.open.set(true);
  }

  protected submit(): void {
    const body = { name: this.name.trim(), daily_questions: dailyLimit(String(this.daily ?? '')) };
    if (!body.name) return;
    const id = this.editing()?.id;
    const call = id
      ? this.api.adminPlansPartialUpdate({ id, patchedPlan: body })
      : this.api.adminPlansCreate({ plan: body as Plan });
    this.save(call, () => {
      this.open.set(false);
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
