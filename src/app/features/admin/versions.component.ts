import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';

import { AdminService, AdminVersion, LanguageEnum, Preview, Source } from '../../api';
import { runtimeConfig } from '../../core/runtime-config';
import { AdminPage } from './admin-page';

/** `/admin/versions`: import a rulebook (look first), index it, put it in force. */
@Component({
  selector: 'app-admin-versions',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, ButtonModule, InputTextModule, MessageModule],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    <div class="admin-table">
      <table>
        <tbody>
          @for (v of versions(); track v.id) {
            <tr>
              <td><strong>{{ v.source_name }} {{ v.edition }}</strong> ({{ v.language }})<br /><span class="muted">{{ v.file_name }}</span></td>
              <td>
                {{ 'admin.versions.articles' | transloco: { n: v.articles } }}
                @if (v.missing_embeddings) { <br /><span class="muted">{{ 'admin.versions.missing' | transloco: { n: v.missing_embeddings } }}</span> }
              </td>
              <td>{{ 'admin.versions.' + (v.active ? 'in_force' : v.state) | transloco }}</td>
              <td class="admin-row">
                @if (v.missing_embeddings) { <p-button class="embed" size="small" severity="secondary" [text]="true" [label]="'admin.versions.embed' | transloco" (onClick)="embed(v)" /> }
                <p-button class="switch" size="small" severity="secondary" [text]="true" [label]="(v.active ? 'admin.deactivate' : 'admin.activate') | transloco" (onClick)="toggle(v)" />
                @if (!v.active) { <p-button size="small" severity="danger" [text]="true" icon="pi pi-trash" [ariaLabel]="'common.delete' | transloco" (onClick)="remove(v)" /> }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    <p-button severity="secondary" [text]="true" icon="pi pi-refresh" [label]="'admin.refresh' | transloco" (onClick)="fetch()" />

    <form class="admin-form import" (ngSubmit)="import()">
      <h2>{{ 'admin.versions.import' | transloco }}</h2>
      <label for="v-file">{{ 'admin.versions.file' | transloco }}</label>
      <input id="v-file" type="file" accept=".md,.txt,.pdf" (change)="choose($any($event.target).files)" />
      <div class="admin-row">
        <select name="source" [(ngModel)]="source" [attr.aria-label]="'admin.versions.source' | transloco">
          @for (s of sources(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }
        </select>
        <select name="language" [(ngModel)]="language" [attr.aria-label]="'admin.language' | transloco">
          @for (l of languages; track l) { <option [value]="l">{{ l }}</option> }
        </select>
        <input pInputText name="edition" [(ngModel)]="edition" [placeholder]="'admin.versions.edition' | transloco" [attr.aria-label]="'admin.versions.edition' | transloco" />
      </div>
      @if (preview(); as p) {
        <div class="preview">
          <p>{{ 'admin.versions.articles' | transloco: { n: p.articles.length } }}</p>
          @for (w of p.warnings; track $index) { <p><i class="pi pi-exclamation-triangle" aria-hidden="true"></i> {{ w }}</p> }
          @for (a of p.articles.slice(0, 100); track $index) { <p><strong>{{ a.number }}</strong> {{ a.title }} {{ a.text }}</p> }
        </div>
      }
      <div class="admin-row">
        <p-button class="look" severity="secondary" [outlined]="true" icon="pi pi-eye" [label]="'admin.versions.preview' | transloco" [disabled]="!file()" [loading]="busy()" (onClick)="look()" />
        <p-button type="submit" icon="pi pi-upload" [label]="'admin.versions.import' | transloco" [disabled]="!preview()" [loading]="busy()" />
      </div>
    </form>

    <form class="admin-form source" (ngSubmit)="addSource()">
      <h2>{{ 'admin.versions.new_source' | transloco }}</h2>
      <div class="admin-row">
        <input pInputText name="name" [(ngModel)]="name" [placeholder]="'admin.versions.source_name' | transloco" [attr.aria-label]="'admin.versions.source_name' | transloco" />
        <input pInputText name="slug" [(ngModel)]="slug" placeholder="slug" aria-label="slug" />
        <input pInputText name="priority" type="number" min="0" [(ngModel)]="priority" [attr.aria-label]="'admin.versions.priority' | transloco" [title]="'admin.versions.priority' | transloco" />
        <p-button type="submit" icon="pi pi-plus" [label]="'common.add' | transloco" [loading]="busy()" />
      </div>
    </form>
  `,
  styleUrl: './admin.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VersionsComponent extends AdminPage {
  private readonly api = inject(AdminService);
  private readonly http = inject(HttpClient);
  private readonly url = `${runtimeConfig().apiBaseUrl}/api/v1/admin/versions/`;

  protected readonly languages = Object.values(LanguageEnum);
  protected readonly versions = signal<AdminVersion[]>([]);
  protected readonly sources = signal<Source[]>([]);
  protected readonly preview = signal<Preview | null>(null);
  protected readonly file = signal<File | null>(null);
  protected source: number | null = null;
  protected language: LanguageEnum = LanguageEnum.Fr;
  protected edition = '';
  protected name = '';
  protected slug = '';
  protected priority = 0;

  constructor() {
    super();
    this.fetch();
    this.fetchSources();
  }

  protected fetch(): void {
    this.load(this.api.adminVersionsList(), (list) => this.versions.set(list));
  }

  protected choose(files: FileList | null): void {
    this.file.set(files?.[0] ?? null);
    this.preview.set(null);
  }

  protected look(): void {
    const file = this.file();
    if (!file) return;
    this.save(
      this.http.post<Preview>(`${this.url}preview/`, this.form({ file })),
      (p) => {
        if (this.file() === file) this.preview.set(p);
      },
      false,
    );
  }

  /** FormData by hand: the generated client types the file as a string. */
  protected import(): void {
    const file = this.file();
    const edition = this.edition.trim();
    if (!file || !this.preview() || this.source === null || !edition) return;
    const body = this.form({ file, source: String(this.source), language: this.language, edition });
    this.save(this.http.post<AdminVersion>(this.url, body), () => {
      this.choose(null);
      this.edition = '';
      this.fetch();
    });
  }

  protected embed(v: AdminVersion): void {
    this.save(this.api.adminVersionsEmbed({ id: v.id }), () => this.fetch());
  }

  protected toggle(v: AdminVersion): void {
    this.save(this.api.adminVersionsUpdate({ id: v.id, patchedVersionPatch: { active: !v.active } }), () => this.fetch());
  }

  protected remove(v: AdminVersion): void {
    this.confirmDelete(`${v.source_name} ${v.edition}`, () =>
      this.save(this.api.adminVersionsDelete({ id: v.id }), () => this.fetch(), false),
    );
  }

  protected addSource(): void {
    const source = { name: this.name.trim(), slug: this.slug.trim(), priority: this.priority };
    if (!source.name || !source.slug) return;
    this.save(this.api.adminSourcesCreate({ source: source as Source }), () => {
      this.name = this.slug = '';
      this.fetchSources();
    });
  }

  private fetchSources(): void {
    this.load(this.api.adminSourcesList(), (list) => {
      this.sources.set(list);
      this.source ??= list[0]?.id ?? null;
    });
  }

  private form(fields: Record<string, string | File>): FormData {
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.append(key, value);
    return data;
  }
}
