import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { DialogModule } from '@openng/optimus-ui/dialog';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';

import { AccountOut, AdminService, AdminUsersListRequestParams, PatchedAccountPatch, Plan, UiLanguageEnum } from '../../api';
import { LocalDatePipe } from '../../core/i18n/local-date';
import { AdminPage } from './admin-page';

export type AccountStatus = NonNullable<AdminUsersListRequestParams['status']>;

/** The state shown for an account, as the API's `status` filter reads it. */
export function statusOf(a: AccountOut): AccountStatus {
  if (!a.is_active) return 'blocked';
  return a.invited ? 'invited' : 'active';
}

/** `/admin/users`: find (filtered on the server: the list is paged), invite, edit, block, delete. */
@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [FormsModule, LocalDatePipe, TranslocoPipe, ButtonModule, DialogModule, InputTextModule, MessageModule],
  template: `
    @if (!dialog() && errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    <div class="admin-toolbar">
      <form class="admin-filters search" (ngSubmit)="search()">
        <input pInputText name="q" type="search" [(ngModel)]="query" [placeholder]="'admin.users.search' | transloco" [attr.aria-label]="'admin.users.search' | transloco" />
        <select class="status-filter" name="status" [(ngModel)]="status" (ngModelChange)="search()" [attr.aria-label]="'admin.state' | transloco">
          <option value="">— {{ 'admin.state' | transloco }} —</option>
          @for (s of statuses; track s) { <option [value]="s">{{ 'admin.users.' + s | transloco }}</option> }
        </select>
        <select class="plan-filter" name="plan" [(ngModel)]="plan" (ngModelChange)="search()" [attr.aria-label]="'admin.users.plan' | transloco">
          <option value="">— {{ 'admin.users.plan' | transloco }} —</option>
          <option value="none">{{ 'admin.users.default_plan' | transloco }}</option>
          @for (p of plans(); track p.id) { <option [value]="'' + p.id">{{ p.name }}</option> }
        </select>
        <p-button type="submit" icon="pi pi-search" [ariaLabel]="'admin.users.search' | transloco" />
      </form>
      <p-button class="add" icon="pi pi-plus" [label]="'common.add' | transloco" (onClick)="openInvite()" />
    </div>
    <div class="admin-table">
      <table>
        <thead>
          <tr>
            <th>{{ 'login.email' | transloco }}</th><th>{{ 'admin.state' | transloco }}</th>
            <th>{{ 'admin.users.plan' | transloco }}</th><th>{{ 'admin.users.until' | transloco }}</th>
            <th>{{ 'admin.users.today' | transloco }}</th><th class="actions"></th>
          </tr>
        </thead>
        <tbody>
          @for (a of accounts(); track a.id) {
            <tr>
              <td>{{ a.email }}<br /><span class="muted">{{ a.first_name }} {{ a.last_name }}</span></td>
              <td class="status">{{ 'admin.users.' + statusOf(a) | transloco }}</td>
              @if (a.is_superuser) {
                <td colspan="2" class="dim">{{ 'admin.plans.unlimited' | transloco }}</td>
              } @else {
                <td>{{ a.plan_in_force }}</td>
                <td>{{ a.plan_until | localDate: 'date' }}</td>
              }
              <td>{{ a.questions_today }}</td>
              <td class="admin-row actions">
                <p-button class="edit" size="small" severity="secondary" [text]="true" icon="pi pi-pencil" [ariaLabel]="'common.edit' | transloco" (onClick)="openEdit(a)" />
                @if (!a.is_superuser) {
                  @if (a.is_active) {
                    <p-button class="block" size="small" severity="danger" [text]="true" [label]="'admin.users.block' | transloco" (onClick)="update(a, { is_active: false })" />
                  } @else {
                    <p-button class="unblock" size="small" [text]="true" [label]="'admin.users.unblock' | transloco" (onClick)="update(a, { is_active: true })" />
                  }
                  <p-button class="delete" size="small" severity="danger" [text]="true" icon="pi pi-trash" [ariaLabel]="'common.delete' | transloco" (onClick)="remove(a)" />
                }
              </td>
            </tr>
          } @empty {
            <tr><td colspan="6" class="muted">{{ 'admin.empty' | transloco }}</td></tr>
          }
        </tbody>
      </table>
    </div>
    @if (accounts().length < count()) { <p-button severity="secondary" [label]="'admin.more' | transloco" (onClick)="more()" /> }

    <p-dialog [visible]="dialog() !== null" (visibleChange)="$event || dialog.set(null)" [modal]="true" [header]="(dialog() === 'invite' ? 'admin.users.invite' : 'admin.users.edit') | transloco" [style]="{ width: 'min(32rem, 95vw)' }">
      @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
      @if (dialog() === 'invite') {
        <form class="dialog-form invite" (ngSubmit)="invite()">
          <label for="u-email">{{ 'login.email' | transloco }}</label>
          <input pInputText id="u-email" name="email" type="email" required [(ngModel)]="email" />
          <label for="u-language">{{ 'admin.language' | transloco }}</label>
          <select id="u-language" name="language" [(ngModel)]="language">
            @for (l of languages; track l) { <option [value]="l">{{ l }}</option> }
          </select>
          <div class="dialog-actions">
            <p-button severity="secondary" [text]="true" [label]="'common.cancel' | transloco" (onClick)="dialog.set(null)" />
            <p-button type="submit" icon="pi pi-send" [label]="'admin.users.invite_send' | transloco" [loading]="busy()" />
          </div>
        </form>
      } @else if (dialog() === 'edit' && editing(); as a) {
        <form class="dialog-form account" (ngSubmit)="submitEdit(a)">
          <p class="muted">{{ a.email }}</p>
          <label for="u-first">{{ 'account.first_name' | transloco }}</label>
          <input pInputText id="u-first" name="first_name" maxlength="150" [(ngModel)]="form.first_name" />
          <label for="u-last">{{ 'account.last_name' | transloco }}</label>
          <input pInputText id="u-last" name="last_name" maxlength="150" [(ngModel)]="form.last_name" />
          @if (!a.is_superuser) {
            <label for="u-plan">{{ 'admin.users.plan' | transloco }}</label>
            <select id="u-plan" name="plan" [(ngModel)]="form.plan">
              <option [ngValue]="null">{{ 'admin.users.default_plan' | transloco }}</option>
              @for (p of plans(); track p.id) { <option [ngValue]="p.id">{{ p.name }}</option> }
            </select>
            <label for="u-until">{{ 'admin.users.until' | transloco }}</label>
            <input pInputText id="u-until" name="plan_until" type="date" [(ngModel)]="form.plan_until" />
            <label class="check"><input id="u-active" name="is_active" type="checkbox" [(ngModel)]="form.is_active" /> {{ 'admin.users.active' | transloco }}</label>
          }
          <div class="dialog-actions">
            <p-button severity="secondary" [text]="true" [label]="'common.cancel' | transloco" (onClick)="dialog.set(null)" />
            <p-button type="submit" icon="pi pi-check" [label]="'common.save' | transloco" [loading]="busy()" />
          </div>
        </form>
      }
    </p-dialog>
  `,
  styleUrl: './admin.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsersComponent extends AdminPage {
  private readonly api = inject(AdminService);
  protected readonly languages = Object.values(UiLanguageEnum);
  protected readonly statuses: AccountStatus[] = ['active', 'invited', 'blocked'];
  protected readonly statusOf = statusOf;
  protected readonly accounts = signal<AccountOut[]>([]);
  protected readonly plans = signal<Plan[]>([]);
  protected readonly count = signal(0);
  /** Which dialog is open: the invitation, an account being edited, or none. */
  protected readonly dialog = signal<'invite' | 'edit' | null>(null);
  protected readonly editing = signal<AccountOut | null>(null);
  protected email = '';
  protected language: UiLanguageEnum = UiLanguageEnum.Fr;
  protected query = '';
  protected status: AccountStatus | '' = '';
  /** A plan id, `none` (the default plan) or empty (all). */
  protected plan = '';
  protected form = { first_name: '', last_name: '', plan: null as number | null, plan_until: '', is_active: true };
  private page = 1;

  constructor() {
    super();
    this.search();
    this.load(this.api.adminPlansList(), (list) => this.plans.set(list));
  }

  protected search(): void {
    this.page = 1;
    this.fetch();
  }

  protected more(): void {
    this.page += 1;
    this.fetch();
  }

  protected openInvite(): void {
    this.email = '';
    this.errorKey.set(null);
    this.dialog.set('invite');
  }

  protected invite(): void {
    const email = this.email.trim();
    if (!email) return;
    this.save(this.api.adminUsersInvite({ invite: { email, ui_language: this.language } }), () => {
      this.dialog.set(null);
      this.search();
    });
  }

  protected openEdit(a: AccountOut): void {
    this.editing.set(a);
    this.form = { first_name: a.first_name ?? '', last_name: a.last_name ?? '', plan: a.plan ?? null, plan_until: a.plan_until ?? '', is_active: a.is_active ?? true };
    this.errorKey.set(null);
    this.dialog.set('edit');
  }

  /** Sends only what changed. */
  protected submitEdit(a: AccountOut): void {
    const f = this.form;
    const next: PatchedAccountPatch = { first_name: f.first_name.trim(), last_name: f.last_name.trim() };
    if (!a.is_superuser) Object.assign(next, { plan: f.plan, plan_until: f.plan_until || null, is_active: f.is_active });
    const before: Record<string, unknown> = { first_name: a.first_name ?? '', last_name: a.last_name ?? '', plan: a.plan ?? null, plan_until: a.plan_until ?? null, is_active: a.is_active };
    const patch = Object.fromEntries(Object.entries(next).filter(([k, v]) => before[k] !== v)) as PatchedAccountPatch;
    if (!Object.keys(patch).length) {
      this.dialog.set(null);
      return;
    }
    this.update(a, patch, () => this.dialog.set(null));
  }

  protected update(account: AccountOut, patchedAccountPatch: PatchedAccountPatch, done?: () => void): void {
    this.save(this.api.adminUsersUpdate({ userId: account.id, patchedAccountPatch }), (updated) => {
      this.accounts.update((list) => list.map((a) => (a.id === updated.id ? updated : a)));
      done?.();
    });
  }

  protected remove(a: AccountOut): void {
    this.confirmDelete(a.email, () =>
      this.save(
        this.api.adminUsersDelete({ userId: a.id }),
        () => {
          this.accounts.update((list) => list.filter((x) => x.id !== a.id));
          this.count.update((n) => n - 1);
        },
        false,
      ),
    );
  }

  private fetch(): void {
    const q = this.query.trim();
    const params: AdminUsersListRequestParams = { page: this.page, ...(q ? { q } : {}), ...(this.status ? { status: this.status } : {}), ...(this.plan ? { plan: this.plan } : {}) };
    this.load(this.api.adminUsersList(params), (p) => {
      this.count.set(p.count);
      this.accounts.update((list) => (this.page === 1 ? p.results : [...list, ...p.results]));
    });
  }
}
