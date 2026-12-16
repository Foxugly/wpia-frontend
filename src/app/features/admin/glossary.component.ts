import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { DialogModule } from '@openng/optimus-ui/dialog';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';

import { AdminService, Glossary } from '../../api';
import { AdminPage } from './admin-page';

/** « a, b » → ['a', 'b'] */
export const words = (text: string): string[] => text.split(',').map((w) => w.trim()).filter(Boolean);

/** `/admin/glossary`: French terms and the English of the rules (filter, add and edit in a dialog, like the users). */
@Component({
  selector: 'app-admin-glossary',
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
    <div class="admin-table">
      <table>
        <thead>
          <tr><th>{{ 'admin.glossary.term' | transloco }}</th><th>{{ 'admin.glossary.english_short' | transloco }}</th><th class="actions"></th></tr>
        </thead>
        <tbody>
          @for (g of shown(); track g.id) {
            <tr>
              <td><strong>{{ g.term_fr }}</strong>@if (g.synonyms_fr?.length) { <br /><span class="muted">{{ g.synonyms_fr!.join(', ') }}</span> }</td>
              <td>{{ g.terms_en.join(', ') }}</td>
              <td class="admin-row actions">
                <p-button class="switch" size="small" severity="secondary" [text]="true" [label]="(g.active ? 'admin.deactivate' : 'admin.activate') | transloco" (onClick)="toggle(g)" />
                <p-button class="edit" size="small" severity="secondary" [text]="true" icon="pi pi-pencil" [ariaLabel]="'common.edit' | transloco" (onClick)="edit(g)" />
                <p-button class="delete" size="small" severity="danger" [text]="true" icon="pi pi-trash" [ariaLabel]="'common.delete' | transloco" (onClick)="remove(g)" />
              </td>
            </tr>
          } @empty {
            <tr><td colspan="3" class="muted">{{ 'admin.empty' | transloco }}</td></tr>
          }
        </tbody>
      </table>
    </div>

    <p-dialog [visible]="open()" (visibleChange)="open.set($event)" [modal]="true" [header]="(editing() ? 'admin.glossary.edit' : 'admin.glossary.new') | transloco" [style]="{ width: 'min(32rem, 95vw)' }">
      <!-- Gone as soon as closed, not after the dialog's closing animation. -->
      @if (open()) {
        <form class="dialog-form glossary-form" (ngSubmit)="submit()">
          @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
          <label for="g-fr">{{ 'admin.glossary.term' | transloco }}</label>
          <input pInputText id="g-fr" name="term" required [(ngModel)]="term" />
          <label for="g-syn">{{ 'admin.glossary.synonyms' | transloco }}</label>
          <input pInputText id="g-syn" name="synonyms" [(ngModel)]="synonyms" />
          <label for="g-en">{{ 'admin.glossary.english' | transloco }}</label>
          <input pInputText id="g-en" name="english" required [(ngModel)]="english" />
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
export class GlossaryComponent extends AdminPage {
  private readonly api = inject(AdminService);
  protected readonly terms = signal<Glossary[]>([]);
  protected readonly filter = signal('');
  /** The terms whose French, synonyms or English contain the filter. */
  protected readonly shown = computed(() => {
    const q = this.filter().trim().toLowerCase();
    if (!q) return this.terms();
    return this.terms().filter((g) => [g.term_fr, ...(g.synonyms_fr ?? []), ...g.terms_en].some((w) => w.toLowerCase().includes(q)));
  });
  protected readonly open = signal(false);
  protected readonly editing = signal<Glossary | null>(null);
  protected term = '';
  protected synonyms = '';
  protected english = '';

  constructor() {
    super();
    this.fetch();
  }

  /** Opens the dialog: empty to add, filled to edit. */
  protected edit(g: Glossary | null): void {
    this.editing.set(g);
    this.term = g?.term_fr ?? '';
    this.synonyms = g?.synonyms_fr?.join(', ') ?? '';
    this.english = g?.terms_en.join(', ') ?? '';
    this.errorKey.set(null);
    this.open.set(true);
  }

  protected submit(): void {
    const body = { term_fr: this.term.trim(), synonyms_fr: words(this.synonyms), terms_en: words(this.english) };
    if (!body.term_fr || !body.terms_en.length) return;
    const id = this.editing()?.id;
    const call = id
      ? this.api.adminGlossaryPartialUpdate({ id, patchedGlossary: body })
      : this.api.adminGlossaryCreate({ glossary: body as Glossary });
    this.save(call, () => {
      this.open.set(false);
      this.fetch();
    });
  }

  protected toggle(g: Glossary): void {
    this.save(this.api.adminGlossaryPartialUpdate({ id: g.id, patchedGlossary: { active: !g.active } }), () => this.fetch());
  }

  protected remove(g: Glossary): void {
    this.confirmDelete(g.term_fr, () => this.save(this.api.adminGlossaryDestroy({ id: g.id }), () => this.fetch(), false));
  }

  private fetch(): void {
    this.load(this.api.adminGlossaryList(), (list) => this.terms.set(list));
  }
}
