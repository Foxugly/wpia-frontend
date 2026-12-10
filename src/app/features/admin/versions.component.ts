import { HttpClient } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { DialogModule } from '@openng/optimus-ui/dialog';
import { FileUploadModule } from '@openng/optimus-ui/fileupload';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';

import { AdminVersion, AdminService, LanguageEnum, PatchedVersionPatch, Preview, Source } from '../../api';
import { runtimeConfig } from '../../core/runtime-config';
import { errorCodeKey } from '../../shared/errors/api-errors';
import { AdminPage } from './admin-page';

/** How often the list is read again while an embedding job runs. */
export const POLL_MS = 5000;

export const embeddingRunning = (list: AdminVersion[]): boolean => list.some((v) => v.embedding?.state === 'running');

/** What the list shows of a version: in force, or its import state. */
export const versionState = (v: AdminVersion): string => (v.active ? 'in_force' : v.state);

export interface VersionFilter {
  q: string;
  source: number | null;
  language: string;
  state: string;
}

export function filterVersions(list: AdminVersion[], f: VersionFilter): AdminVersion[] {
  const q = f.q.trim().toLowerCase();
  return list.filter(
    (v) =>
      (!q || `${v.source_name} ${v.edition} ${v.file_name}`.toLowerCase().includes(q)) &&
      (f.source === null || v.source === f.source) &&
      (!f.language || v.language === f.language) &&
      (!f.state || versionState(v) === f.state),
  );
}

/** `/admin/versions`: import a rulebook (look first), index it, put it in force, edit, delete. */
@Component({
  selector: 'app-admin-versions',
  standalone: true,
  imports: [FormsModule, TranslocoPipe, ButtonModule, DialogModule, FileUploadModule, InputTextModule, MessageModule],
  template: `
    @if (!dialog() && errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    <div class="admin-toolbar">
      <div class="admin-filters">
        <input pInputText class="filter" type="search" [ngModel]="filter().q" (ngModelChange)="setFilter({ q: $event })" [placeholder]="'admin.filter' | transloco" [attr.aria-label]="'admin.filter' | transloco" />
        <select class="source-filter" [ngModel]="filter().source" (ngModelChange)="setFilter({ source: $event })" [attr.aria-label]="'admin.versions.source' | transloco">
          <option [ngValue]="null">— {{ 'admin.versions.source' | transloco }} —</option>
          @for (s of sources(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }
        </select>
        <select class="language-filter" [ngModel]="filter().language" (ngModelChange)="setFilter({ language: $event })" [attr.aria-label]="'admin.language' | transloco">
          <option value="">— {{ 'admin.language' | transloco }} —</option>
          @for (l of languages; track l) { <option [value]="l">{{ l }}</option> }
        </select>
        <select class="state-filter" [ngModel]="filter().state" (ngModelChange)="setFilter({ state: $event })" [attr.aria-label]="'admin.state' | transloco">
          <option value="">— {{ 'admin.state' | transloco }} —</option>
          @for (s of states; track s) { <option [value]="s">{{ 'admin.versions.' + s | transloco }}</option> }
        </select>
        <p-button severity="secondary" [text]="true" icon="pi pi-refresh" [ariaLabel]="'admin.refresh' | transloco" [title]="'admin.refresh' | transloco" (onClick)="fetch()" />
      </div>
      <div class="admin-row">
        <p-button class="add" icon="pi pi-plus" [label]="'common.add' | transloco" (onClick)="openImport()" />
      </div>
    </div>
    <div class="admin-table">
      <table>
        <thead>
          <tr>
            <th>{{ 'admin.nav.versions' | transloco }}</th><th>{{ 'admin.versions.valid_from' | transloco }}</th>
            <th>{{ 'admin.versions.content' | transloco }}</th><th>{{ 'admin.state' | transloco }}</th><th></th>
          </tr>
        </thead>
        <tbody>
          @for (v of shown(); track v.id) {
            <tr>
              <td><strong>{{ v.source_name }} {{ v.edition }}</strong> ({{ v.language }})<br /><span class="muted">{{ v.file_name }}</span></td>
              <td>@if (v.valid_from || v.valid_to) { {{ v.valid_from }}@if (v.valid_to) { → {{ v.valid_to }} } } @else { <span class="muted">—</span> }</td>
              <td>
                {{ 'admin.versions.articles' | transloco: { n: v.articles } }}
                @if (v.missing_embeddings) { <br /><span class="muted">{{ 'admin.versions.missing' | transloco: { n: v.missing_embeddings } }}</span> }
                @if (v.embedding; as job) {
                  <br />
                  @switch (job.state) {
                    @case ('running') {
                      <span class="job running" role="status">
                        <i class="pi pi-spin pi-spinner" aria-hidden="true"></i>
                        {{ 'admin.versions.job_running' | transloco: { done: job.done, total: job.total } }}
                      </span>
                      <br /><progress [value]="job.done" [max]="job.total || 1" [attr.aria-label]="'admin.versions.job_running' | transloco: { done: job.done, total: job.total }"></progress>
                    }
                    @case ('failed') {
                      <span class="job failed">{{ 'admin.versions.job_failed' | transloco }} — {{ jobErrorKey(job.error) | transloco }}</span>
                    }
                    @default { <span class="job done muted">{{ 'admin.versions.job_done' | transloco }}</span> }
                  }
                }
              </td>
              <td>{{ 'admin.versions.' + state(v) | transloco }}</td>
              <td class="admin-row">
                @if (v.embedding?.state === 'failed') {
                  <p-button class="embed relaunch" size="small" severity="secondary" [text]="true" icon="pi pi-replay" [label]="'admin.versions.relaunch' | transloco" (onClick)="embed(v)" />
                } @else if (v.missing_embeddings && v.embedding?.state !== 'running') {
                  <p-button class="embed" size="small" severity="secondary" [text]="true" [label]="'admin.versions.embed' | transloco" (onClick)="embed(v)" />
                }
                <p-button class="switch" size="small" severity="secondary" [text]="true" [label]="(v.active ? 'admin.deactivate' : 'admin.activate') | transloco" (onClick)="toggle(v)" />
                <p-button class="edit" size="small" severity="secondary" [text]="true" icon="pi pi-pencil" [ariaLabel]="'common.edit' | transloco" (onClick)="openEdit(v)" />
                @if (!v.active) { <p-button class="delete" size="small" severity="danger" [text]="true" icon="pi pi-trash" [ariaLabel]="'common.delete' | transloco" (onClick)="remove(v)" /> }
              </td>
            </tr>
          } @empty {
            <tr><td colspan="5" class="muted">{{ 'admin.empty' | transloco }}</td></tr>
          }
        </tbody>
      </table>
    </div>

    <p-dialog [visible]="dialog() !== null" (visibleChange)="$event || dialog.set(null)" [modal]="true" [header]="header() | transloco" [style]="{ width: 'min(40rem, 95vw)' }">
      @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
      @switch (dialog()) {
        @case ('import') {
          <form class="dialog-form import" (ngSubmit)="import()">
            <span class="field-label" id="v-file-label">{{ 'admin.versions.file' | transloco }}</span>
            <p-fileupload class="file" mode="basic" accept=".md,.txt,.pdf" [customUpload]="true" [auto]="false" chooseIcon="pi pi-file" uploadIcon="pi pi-file" [chooseLabel]="'admin.versions.choose' | transloco" [chooseButtonProps]="{ severity: 'secondary', outlined: true }" [files]="chosen()" (onSelect)="choose($event.currentFiles)" />
            <label for="v-source">{{ 'admin.versions.source' | transloco }}</label>
            <div class="source-row">
              <select id="v-source" name="source" [(ngModel)]="source">
                @for (s of sources(); track s.id) { <option [ngValue]="s.id">{{ s.name }}</option> }
              </select>
              <p-button class="add-source" severity="secondary" [outlined]="true" icon="pi pi-plus" [ariaLabel]="'admin.versions.new_source' | transloco" [title]="'admin.versions.new_source' | transloco" (onClick)="openSource()" />
            </div>
            <label for="v-language">{{ 'admin.language' | transloco }}</label>
            <select id="v-language" name="language" [(ngModel)]="language">
              @for (l of languages; track l) { <option [value]="l">{{ l }}</option> }
            </select>
            <label for="v-edition">{{ 'admin.versions.edition' | transloco }}</label>
            <input pInputText id="v-edition" name="edition" maxlength="60" [(ngModel)]="edition" />
            <label for="v-from">{{ 'admin.versions.valid_from' | transloco }}</label>
            <input pInputText id="v-from" name="valid_from" type="date" [(ngModel)]="validFrom" />
            <label for="v-to">{{ 'admin.versions.valid_to' | transloco }}</label>
            <input pInputText id="v-to" name="valid_to" type="date" [(ngModel)]="validTo" />
            @if (preview(); as p) {
              <div class="preview">
                <p>{{ 'admin.versions.articles' | transloco: { n: p.articles.length } }}</p>
                @for (w of p.warnings; track $index) { <p><i class="pi pi-exclamation-triangle" aria-hidden="true"></i> {{ w }}</p> }
                @for (a of p.articles.slice(0, 100); track $index) { <p><strong>{{ a.number }}</strong> {{ a.title }} {{ a.text }}</p> }
              </div>
            }
            <div class="dialog-actions">
              <p-button severity="secondary" [text]="true" [label]="'common.cancel' | transloco" (onClick)="dialog.set(null)" />
              <p-button class="look" severity="secondary" [outlined]="true" icon="pi pi-eye" [label]="'admin.versions.preview' | transloco" [disabled]="!file()" [loading]="busy()" (onClick)="look()" />
              <p-button type="submit" icon="pi pi-upload" [label]="'admin.versions.import' | transloco" [disabled]="!preview()" [loading]="busy()" />
            </div>
          </form>
        }
        @case ('edit') {
          @if (editing(); as v) {
            <form class="dialog-form version" (ngSubmit)="submitEdit(v)">
              <p class="muted">{{ v.source_name }} ({{ v.language }}) — {{ v.file_name }}</p>
              <label for="e-edition">{{ 'admin.versions.edition' | transloco }}</label>
              <input pInputText id="e-edition" name="edition" required maxlength="60" [(ngModel)]="edition" />
              <label for="e-from">{{ 'admin.versions.valid_from' | transloco }}</label>
              <input pInputText id="e-from" name="valid_from" type="date" [(ngModel)]="validFrom" />
              <label for="e-to">{{ 'admin.versions.valid_to' | transloco }}</label>
              <input pInputText id="e-to" name="valid_to" type="date" [(ngModel)]="validTo" />
              <div class="dialog-actions">
                <p-button severity="secondary" [text]="true" [label]="'common.cancel' | transloco" (onClick)="dialog.set(null)" />
                <p-button type="submit" icon="pi pi-check" [label]="'common.save' | transloco" [loading]="busy()" />
              </div>
            </form>
          }
        }
        @case ('source') {
          <form class="dialog-form source" (ngSubmit)="addSource()">
            <label for="s-name">{{ 'admin.versions.source_name' | transloco }}</label>
            <input pInputText id="s-name" name="name" required [(ngModel)]="name" />
            <label for="s-slug">slug</label>
            <input pInputText id="s-slug" name="slug" required [(ngModel)]="slug" />
            <label for="s-priority">{{ 'admin.versions.priority' | transloco }}</label>
            <input pInputText id="s-priority" name="priority" type="number" min="0" [(ngModel)]="priority" />
            <div class="dialog-actions">
              <p-button class="cancel" severity="secondary" [text]="true" [label]="'common.cancel' | transloco" (onClick)="show('import')" />
              <p-button type="submit" icon="pi pi-plus" [label]="'common.add' | transloco" [loading]="busy()" />
            </div>
          </form>
        }
      }
    </p-dialog>
  `,
  styleUrl: './admin.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VersionsComponent extends AdminPage {
  private readonly api = inject(AdminService);
  private readonly http = inject(HttpClient);
  private readonly url = `${runtimeConfig().apiBaseUrl}/api/v1/admin/versions/`;

  protected readonly languages = Object.values(LanguageEnum);
  protected readonly states = ['in_force', 'ready', 'importing', 'failed'];
  protected readonly state = versionState;
  protected readonly jobErrorKey = errorCodeKey;
  private poll: ReturnType<typeof setTimeout> | undefined;
  protected readonly versions = signal<AdminVersion[]>([]);
  protected readonly sources = signal<Source[]>([]);
  protected readonly filter = signal<VersionFilter>({ q: '', source: null, language: '', state: '' });
  protected readonly shown = computed(() => filterVersions(this.versions(), this.filter()));
  protected readonly preview = signal<Preview | null>(null);
  protected readonly file = signal<File | null>(null);
  /** The file chosen, shown again by the import dialog when back from a new source. */
  protected readonly chosen = computed(() => {
    const file = this.file();
    return file ? [file] : [];
  });
  /** Which dialog is open. */
  protected readonly dialog = signal<'import' | 'edit' | 'source' | null>(null);
  protected readonly editing = signal<AdminVersion | null>(null);
  protected readonly header = computed(
    () => ({ import: 'admin.versions.import', edit: 'admin.versions.edit', source: 'admin.versions.new_source' })[this.dialog() ?? 'import'],
  );
  protected source: number | null = null;
  protected language: LanguageEnum = LanguageEnum.Fr;
  protected edition = '';
  protected validFrom = '';
  protected validTo = '';
  protected name = '';
  protected slug = '';
  protected priority = 0;

  constructor() {
    super();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.poll));
    this.fetch();
    this.fetchSources();
  }

  /** Reads the list, then again every POLL_MS while a job runs. */
  protected fetch(): void {
    clearTimeout(this.poll);
    this.load(this.api.adminVersionsList(), (list) => {
      this.versions.set(list);
      clearTimeout(this.poll);
      if (embeddingRunning(list)) this.poll = setTimeout(() => this.fetch(), POLL_MS);
    });
  }

  protected setFilter(change: Partial<VersionFilter>): void {
    this.filter.update((f) => ({ ...f, ...change }));
  }

  protected openImport(): void {
    this.choose(null);
    this.edition = this.validFrom = this.validTo = '';
    this.show('import');
  }

  protected choose(files: readonly File[] | null): void {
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
    const dates = { ...(this.validFrom ? { valid_from: this.validFrom } : {}), ...(this.validTo ? { valid_to: this.validTo } : {}) };
    const body = this.form({ file, source: String(this.source), language: this.language, edition, ...dates });
    this.save(this.http.post<AdminVersion>(this.url, body), () => {
      this.dialog.set(null);
      this.choose(null);
      this.fetch();
    });
  }

  protected openEdit(v: AdminVersion): void {
    this.editing.set(v);
    this.edition = v.edition;
    this.validFrom = v.valid_from ?? '';
    this.validTo = v.valid_to ?? '';
    this.show('edit');
  }

  /** Sends only what changed. */
  protected submitEdit(v: AdminVersion): void {
    const next = { edition: this.edition.trim(), valid_from: this.validFrom || null, valid_to: this.validTo || null };
    if (!next.edition) return;
    const patch: PatchedVersionPatch = {};
    if (next.edition !== v.edition) patch.edition = next.edition;
    if (next.valid_from !== v.valid_from) patch.valid_from = next.valid_from;
    if (next.valid_to !== v.valid_to) patch.valid_to = next.valid_to;
    if (!Object.keys(patch).length) {
      this.dialog.set(null);
      return;
    }
    this.save(this.api.adminVersionsUpdate({ id: v.id, patchedVersionPatch: patch }), (updated) => {
      this.versions.update((list) => list.map((x) => (x.id === updated.id ? updated : x)));
      this.dialog.set(null);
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

  /** From the import dialog, which it goes back to (the file and fields kept). */
  protected openSource(): void {
    this.name = this.slug = '';
    this.priority = 0;
    this.show('source');
  }

  protected addSource(): void {
    const source = { name: this.name.trim(), slug: this.slug.trim(), priority: this.priority };
    if (!source.name || !source.slug) return;
    this.save(this.api.adminSourcesCreate({ source: source as Source }), (created) => {
      this.source = created.id;
      this.fetchSources();
      this.show('import');
    });
  }

  protected show(dialog: 'import' | 'edit' | 'source'): void {
    this.errorKey.set(null);
    this.dialog.set(dialog);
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
