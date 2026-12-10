import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';

import { AdminService, Glossary } from '../../api';
import { AdminPage } from './admin-page';

/** « a, b » → ['a', 'b'] */
export const words = (text: string): string[] => text.split(',').map((w) => w.trim()).filter(Boolean);

/** `/admin/glossary`: French terms and the English of the rules. */
@Component({
  selector: 'app-admin-glossary',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, ButtonModule, InputTextModule, MessageModule],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    <form class="admin-form" (ngSubmit)="submit()">
      <h2>{{ (editing() ? 'common.edit' : 'common.add') | transloco }}</h2>
      <label for="g-fr">{{ 'admin.glossary.term' | transloco }}</label>
      <input pInputText id="g-fr" name="term" [(ngModel)]="term" />
      <label for="g-syn">{{ 'admin.glossary.synonyms' | transloco }}</label>
      <input pInputText id="g-syn" name="synonyms" [(ngModel)]="synonyms" />
      <label for="g-en">{{ 'admin.glossary.english' | transloco }}</label>
      <input pInputText id="g-en" name="english" [(ngModel)]="english" />
      <div class="admin-row">
        <p-button type="submit" icon="pi pi-check" [label]="'common.save' | transloco" [loading]="busy()" />
        @if (editing()) { <p-button severity="secondary" [text]="true" [label]="'common.cancel' | transloco" (onClick)="edit(null)" /> }
      </div>
    </form>
    <div class="admin-table">
      <table>
        <tbody>
          @for (g of terms(); track g.id) {
            <tr>
              <td><strong>{{ g.term_fr }}</strong> <span class="muted">{{ g.synonyms_fr?.join(', ') }}</span></td>
              <td>{{ g.terms_en.join(', ') }}</td>
              <td class="admin-row actions">
                <p-button class="switch" size="small" severity="secondary" [text]="true" [label]="(g.active ? 'admin.deactivate' : 'admin.activate') | transloco" (onClick)="toggle(g)" />
                <p-button size="small" severity="secondary" [text]="true" icon="pi pi-pencil" [ariaLabel]="'common.edit' | transloco" (onClick)="edit(g)" />
                <p-button size="small" severity="danger" [text]="true" icon="pi pi-trash" [ariaLabel]="'common.delete' | transloco" (onClick)="remove(g)" />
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
export class GlossaryComponent extends AdminPage {
  private readonly api = inject(AdminService);
  protected readonly terms = signal<Glossary[]>([]);
  protected readonly editing = signal<Glossary | null>(null);
  protected term = '';
  protected synonyms = '';
  protected english = '';

  constructor() {
    super();
    this.fetch();
  }

  protected edit(g: Glossary | null): void {
    this.editing.set(g);
    this.term = g?.term_fr ?? '';
    this.synonyms = g?.synonyms_fr?.join(', ') ?? '';
    this.english = g?.terms_en.join(', ') ?? '';
  }

  protected submit(): void {
    const body = { term_fr: this.term.trim(), synonyms_fr: words(this.synonyms), terms_en: words(this.english) };
    if (!body.term_fr || !body.terms_en.length) return;
    const id = this.editing()?.id;
    const call = id
      ? this.api.adminGlossaryPartialUpdate({ id, patchedGlossary: body })
      : this.api.adminGlossaryCreate({ glossary: body as Glossary });
    this.save(call, () => {
      this.edit(null);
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
