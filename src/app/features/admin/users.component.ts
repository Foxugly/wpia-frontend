import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';

import { AccountOut, AdminService, PatchedAccountPatch, Plan, UiLanguageEnum } from '../../api';
import { AdminPage } from './admin-page';

/** `/admin/users`: invite, find, block an account, choose its plan. */
@Component({
  selector: 'app-admin-users',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, ButtonModule, InputTextModule, MessageModule],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    <form class="admin-form invite" (ngSubmit)="invite()">
      <h2>{{ 'admin.users.invite' | transloco }}</h2>
      <div class="admin-row">
        <input pInputText name="email" type="email" required [(ngModel)]="email" [placeholder]="'login.email' | transloco" [attr.aria-label]="'login.email' | transloco" />
        <select name="language" [(ngModel)]="language" [attr.aria-label]="'admin.language' | transloco">
          @for (l of languages; track l) { <option [value]="l">{{ l }}</option> }
        </select>
        <p-button type="submit" icon="pi pi-send" [label]="'admin.users.invite_send' | transloco" [loading]="busy()" />
      </div>
    </form>
    <form class="admin-row search" (ngSubmit)="search()">
      <input pInputText name="q" type="search" [(ngModel)]="query" [placeholder]="'admin.users.search' | transloco" [attr.aria-label]="'admin.users.search' | transloco" />
      <p-button type="submit" icon="pi pi-search" [ariaLabel]="'admin.users.search' | transloco" />
    </form>
    <div class="admin-table">
      <table>
        <thead>
          <tr>
            <th>{{ 'login.email' | transloco }}</th><th>{{ 'admin.state' | transloco }}</th>
            <th>{{ 'admin.users.plan' | transloco }}</th><th>{{ 'admin.users.until' | transloco }}</th>
            <th>{{ 'admin.users.today' | transloco }}</th><th></th>
          </tr>
        </thead>
        <tbody>
          @for (a of accounts(); track a.id) {
            <tr>
              <td>{{ a.email }}<br /><span class="muted">{{ a.first_name }} {{ a.last_name }}</span></td>
              <td>{{ 'admin.users.' + (a.is_active ? 'active' : a.invited ? 'invited' : 'blocked') | transloco }}</td>
              @if (a.is_superuser) {
                <td colspan="2" class="muted">{{ 'admin.plans.unlimited' | transloco }}</td>
              } @else {
                <td>
                  <select class="plan" [ngModel]="a.plan ?? null" (ngModelChange)="update(a, { plan: $event })" [attr.aria-label]="'admin.users.plan' | transloco">
                    <option [ngValue]="null">{{ 'admin.users.default_plan' | transloco }}</option>
                    @for (p of plans(); track p.id) { <option [ngValue]="p.id">{{ p.name }}</option> }
                  </select>
                  @if (a.plan_in_force) { <br /><span class="muted">{{ a.plan_in_force }}</span> }
                </td>
                <td>
                  <input class="until" type="date" [value]="a.plan_until ?? ''" (change)="update(a, { plan_until: $any($event.target).value || null })" [attr.aria-label]="'admin.users.until' | transloco" />
                </td>
              }
              <td>{{ a.questions_today }}</td>
              <td>
                @if (!a.is_superuser) {
                  @if (a.is_active) {
                    <p-button class="block" size="small" severity="danger" [text]="true" [label]="'admin.users.block' | transloco" (onClick)="setActive(a, false)" />
                  } @else if (!a.invited) {
                    <p-button class="unblock" size="small" [text]="true" [label]="'admin.users.unblock' | transloco" (onClick)="setActive(a, true)" />
                  }
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (accounts().length < count()) { <p-button severity="secondary" [label]="'admin.more' | transloco" (onClick)="more()" /> }
  `,
  styleUrl: './admin.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsersComponent extends AdminPage {
  private readonly api = inject(AdminService);
  protected readonly languages = Object.values(UiLanguageEnum);
  protected readonly accounts = signal<AccountOut[]>([]);
  protected readonly plans = signal<Plan[]>([]);
  protected readonly count = signal(0);
  protected email = '';
  protected language: UiLanguageEnum = UiLanguageEnum.Fr;
  protected query = '';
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

  protected invite(): void {
    const email = this.email.trim();
    if (!email) return;
    this.save(this.api.adminUsersInvite({ invite: { email, ui_language: this.language } }), () => {
      this.email = '';
      this.search();
    });
  }

  protected setActive(account: AccountOut, is_active: boolean): void {
    this.update(account, { is_active });
  }

  protected update(account: AccountOut, patchedAccountPatch: PatchedAccountPatch): void {
    this.save(this.api.adminUsersUpdate({ userId: account.id, patchedAccountPatch }), (updated) =>
      this.accounts.update((list) => list.map((a) => (a.id === updated.id ? updated : a))),
    );
  }

  private fetch(): void {
    const q = this.query.trim();
    this.load(this.api.adminUsersList({ page: this.page, ...(q ? { q } : {}) }), (p) => {
      this.count.set(p.count);
      this.accounts.update((list) => (this.page === 1 ? p.results : [...list, ...p.results]));
    });
  }
}
