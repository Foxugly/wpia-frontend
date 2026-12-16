import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { ButtonModule } from '@openng/optimus-ui/button';
import { InputTextModule } from '@openng/optimus-ui/inputtext';
import { MessageModule } from '@openng/optimus-ui/message';
import { TagModule } from '@openng/optimus-ui/tag';
import { TreeNode } from '@openng/optimus-ui/api';
import { TextareaModule } from '@openng/optimus-ui/textarea';
import { TreeSelectModule } from '@openng/optimus-ui/treeselect';

import { AdminInterpretationsListRequestParams, AdminService, Article, CarryProposal, Interpretation, RuleVersion, RulesService, Translation, TranslationMember } from '../../api';
import { AdminPage } from './admin-page';
import { BulkReplayComponent } from './bulk-replay.component';
import { InterpretationCountsService } from './interpretation-counts.service';
import { QuestionCountsService } from './question-counts.service';
import { InterpretationHistoryComponent } from './interpretation-history.component';
import { InterpretationsGuideComponent } from './interpretations-guide.component';
import { renumber, renumberings } from './renumber';

/** The longest title the API takes. */
const TITLE_MAX = 200;

/** The tag of each state but `current`. */
const STATE_SEVERITY: Record<string, 'warn' | 'success' | 'secondary'> = { to_carry: 'warn', carried: 'success', archived: 'secondary' };

/** One language of a group of translations: « NL ✓ », « EN ✎ » (draft), « FR ⚠ » (to review). */
export function languageMark(m: TranslationMember): string {
  const mark = m.status === 'draft' ? '✎' : m.translation_stale ? '⚠' : '✓';
  return `${m.language.toUpperCase()} ${mark}`;
}

const short = (text: string): string => (text.length > 80 ? `${text.slice(0, 79)}…` : text);

/** The node of that key, at any depth. */
export function findNode<T>(nodes: TreeNode<T>[], key: string): TreeNode<T> | null {
  for (const node of nodes) {
    if (node.key === key) return node;
    const below = findNode(node.children ?? [], key);
    if (below) return below;
  }
  return null;
}

/**
 * The articles of a version as a tree, by their parents, in the rulebook's order. A root in a
 * section (an appendix) sits under a node of that section, which cannot be picked.
 */
export function articleTree(articles: Article[]): TreeNode<Article>[] {
  const nodes = new Map<number, TreeNode<Article>>();
  for (const a of articles) {
    nodes.set(a.id, { key: String(a.id), label: `${a.number} ${short(a.title || a.text)}`.trim(), data: a, children: [], leaf: true });
  }
  const roots: TreeNode<Article>[] = [];
  const sections = new Map<string, TreeNode<Article>>();
  for (const a of articles) {
    const node = nodes.get(a.id)!;
    const parent = a.parent === null ? undefined : nodes.get(a.parent);
    if (parent) {
      parent.children!.push(node);
      parent.leaf = false;
    } else if (a.section) {
      let section = sections.get(a.section);
      if (!section) {
        section = { key: `section:${a.section}`, label: a.section, selectable: false, children: [], leaf: false };
        sections.set(a.section, section);
        roots.push(section);
      }
      section.children!.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

/** `/admin/interpretations`: official readings attached to one or several articles of a version. */
@Component({
  selector: 'app-admin-interpretations',
  standalone: true,
  imports: [
    FormsModule,
    TranslocoPipe,
    ButtonModule,
    InputTextModule,
    MessageModule,
    TagModule,
    TextareaModule,
    TreeSelectModule,
    InterpretationHistoryComponent,
    BulkReplayComponent,
    InterpretationsGuideComponent,
  ],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
    @if (offer(); as o) {
      <div class="translate-offer admin-row">
        <p-message severity="success" [text]="'admin.translations.offer' | transloco" />
        <p-button class="translate-propose" size="small" icon="pi pi-language" [label]="(busy() ? 'admin.translations.translating' : 'admin.translations.propose') | transloco" [loading]="busy()" (onClick)="translate(o)" />
        <p-button size="small" severity="secondary" [text]="true" icon="pi pi-times" [ariaLabel]="'common.cancel' | transloco" (onClick)="offer.set(null)" />
      </div>
    }
    @if (bulkOf(); as b) {
      <article class="card bulk-card">
        <div class="admin-row">
          <strong>{{ 'admin.bulk_replay.title' | transloco }} — {{ b.title }}</strong>
          <p-button class="bulk-close" size="small" severity="secondary" [text]="true" icon="pi pi-times" [ariaLabel]="'common.close' | transloco" (onClick)="bulkOf.set(null)" />
        </div>
        <app-bulk-replay [interpretation]="b.id" />
      </article>
    }
    @if (translated(); as list) {
      <section class="translated" role="status">
        @if (!list.length) { <p class="muted">{{ 'admin.translations.none' | transloco }}</p> }
        <ul>
          @for (t of list; track t.version) {
            <li>
              @if (t.interpretation; as d) {
                {{ 'admin.translations.drafted' | transloco: { version: t.version_label } }}
                @if (t.missing.length) { — <span class="missing">{{ 'admin.translations.missing' | transloco: { numbers: t.missing.join(', ') } }}</span> }
                <p-button class="open-translation" size="small" severity="secondary" [text]="true" icon="pi pi-file-edit" [label]="'admin.interpretations.open_draft' | transloco" (onClick)="openDraft(d.id)" />
              } @else {
                <span class="missing">{{ 'admin.translations.skipped' | transloco: { version: t.version_label } }}</span>
              }
            </li>
          }
        </ul>
      </section>
    }
    @if (formShown()) {
    <form class="admin-form" (ngSubmit)="submit()">
      <h2>{{ (carrying() ? 'admin.interpretations.carry' : editing() ? 'common.edit' : 'common.add') | transloco }}</h2>
      @if (fromQuestion() || fromReport()) { <p-message class="from-question" severity="info" [text]="'admin.interpretations.from_question' | transloco" /> }
      @if (editing(); as e) {
        <div class="admin-row">
          <span class="muted">{{ e.version_label }}</span>
          @if (e.status === 'draft') { <p-tag class="draft" severity="info" [value]="'admin.drafts.badge.' + e.author | transloco" /> }
        </div>
        @if (e.status === 'draft') { <p-message severity="info" [text]="'admin.drafts.help' | transloco" /> }
      }
      @if (carrying(); as c) {
        <p-message severity="info" [text]="'admin.interpretations.carry_help' | transloco: { from: c.note.version_label, to: c.proposal.target.label }" />
        <div class="compare">
          @for (a of c.proposal.articles; track a.number) {
            <section class="pair" [class.pair--changed]="a.changed">
              <div class="admin-row">
                <strong>{{ a.number }}</strong>
                <p-tag [severity]="a.new ? (a.changed ? 'warn' : 'success') : 'danger'" [value]="'admin.interpretations.' + (a.new ? (a.changed ? 'changed' : 'unchanged') : 'missing') | transloco" />
              </div>
              @if (a.suggestions.length) {
                <div class="suggestions">
                  <span class="muted">{{ 'admin.interpretations.suggestions_help' | transloco }}</span>
                  @for (s of a.suggestions; track s.id) {
                    <label class="suggestion">
                      <input type="checkbox" [checked]="ticked().has(s.id)" (change)="tick(s.id, $any($event.target).checked)" />
                      {{ 'admin.interpretations.suggestion' | transloco: { number: s.number, title: s.title, similarity: percent(s.similarity) } }}
                    </label>
                  }
                </div>
              } @else if (!a.new) {
                <p class="muted no-suggestion">{{ 'admin.interpretations.no_suggestion' | transloco }}</p>
              }
              <div class="sides">
                <div><span class="muted">{{ c.note.version_label }}</span><p class="old">@if (a.old.title) { <strong>{{ a.old.title }}</strong><br /> }{{ a.old.text }}</p></div>
                <div><span class="muted">{{ c.proposal.target.label }}</span>
                  @if (a.new; as n) { <p class="new">@if (n.title) { <strong>{{ n.title }}</strong><br /> }{{ n.text }}</p> } @else { <p class="new muted">{{ 'admin.interpretations.missing_help' | transloco }}</p> }
                </div>
              </div>
            </section>
          }
        </div>
        @if (c.note.carried_to) {
          <div class="admin-row pending">
            <p-message severity="info" [text]="'admin.interpretations.pending_draft' | transloco" />
            <p-button class="open-draft" size="small" severity="secondary" [outlined]="true" icon="pi pi-file-edit" [label]="'admin.interpretations.open_draft' | transloco" (onClick)="openDraft(c.note.carried_to)" />
          </div>
        }
        @if (rewritten()) {
          <div class="claude-update">
            <p-button class="propose-update" size="small" severity="secondary" [outlined]="true" icon="pi pi-sparkles" [label]="(busy() ? 'admin.interpretations.claude_updating' : 'admin.interpretations.claude_update') | transloco" [loading]="busy()" (onClick)="proposeUpdate()" />
            <span class="muted">{{ 'admin.interpretations.claude_update_help' | transloco }}</span>
          </div>
        }
      }
      <label for="i-version">{{ 'admin.interpretations.version' | transloco }}</label>
      <select id="i-version" name="version" [ngModel]="version()" (ngModelChange)="pick($event)" [disabled]="!!carrying()">
        @for (v of versions(); track v.id) { <option [ngValue]="v.id">{{ v.source }} {{ v.edition }} ({{ v.language }})</option> }
      </select>
      <label for="i-article">{{ 'admin.interpretations.number' | transloco }}</label>
      <!-- Picking a chapter does not pick its articles: no propagation. -->
      <p-treeselect
        inputId="i-article"
        name="articles"
        [options]="tree()"
        [(ngModel)]="picked"
        selectionMode="checkbox"
        display="chip"
        [propagateSelectionUp]="false"
        [propagateSelectionDown]="false"
        [filter]="true"
        filterBy="label"
        [filterPlaceholder]="'admin.interpretations.find' | transloco"
        [placeholder]="'admin.interpretations.pick' | transloco"
        [emptyMessage]="'admin.interpretations.no_article' | transloco"
        [showClear]="true"
        scrollHeight="24rem"
        [fluid]="true"
        appendTo="body"
      />
      @for (a of chosen(); track a.id) { <span class="muted found">{{ a.number }} {{ a.title || a.text }}</span> }
      <label for="i-title">{{ 'admin.interpretations.title' | transloco }}</label>
      <input pInputText id="i-title" name="title" [(ngModel)]="title" />
      <label for="i-text">{{ 'admin.interpretations.text' | transloco }}</label>
      <textarea pTextarea id="i-text" name="text" rows="5" [(ngModel)]="text"></textarea>
      @if (renumbering().length) {
        <section class="references">
          <strong>{{ 'admin.interpretations.references' | transloco }}</strong>
          <ul>
            @for (r of renumbering(); track r.number) {
              <li [class.reference--none]="r.to === null" [class.reference--changed]="r.to !== null && r.to !== r.number">
                @if (r.to === null) {
                  <i class="pi pi-exclamation-triangle" aria-hidden="true"></i> {{ 'admin.interpretations.reference_none' | transloco: { number: r.number } }}
                } @else if (r.to === r.number) {
                  {{ 'admin.interpretations.reference_same' | transloco: { number: r.number } }}
                } @else {
                  {{ 'admin.interpretations.reference_to' | transloco: { number: r.number, to: r.to } }}
                }
              </li>
            }
          </ul>
          <p-button class="renumber" size="small" severity="secondary" [outlined]="true" icon="pi pi-sort-numeric-down" [label]="'admin.interpretations.renumber' | transloco" [disabled]="!renumberable()" (onClick)="applyRenumber()" />
        </section>
      }
      <label for="i-origin">{{ 'admin.interpretations.origin' | transloco }}</label>
      <input pInputText id="i-origin" name="origin" [(ngModel)]="origin" />
      <div class="admin-row">
        <p-button type="submit" [icon]="drafting() ? 'pi pi-save' : 'pi pi-check'" [severity]="drafting() ? 'secondary' : undefined" [label]="(drafting() ? 'admin.drafts.keep' : 'common.save') | transloco" [loading]="busy()" />
        @if (drafting()) { <p-button class="validate" icon="pi pi-check" [label]="'admin.drafts.validate' | transloco" [loading]="busy()" (onClick)="submit(true)" /> }
        @if (!fromQuestion() && !fromReport()) { <p-button class="cancel" severity="secondary" [text]="true" [label]="'common.cancel' | transloco" (onClick)="edit(null)" /> }
      </div>
    </form>
    }
    <div class="admin-toolbar">
      <div class="admin-filters">
        <select class="state-filter" name="state" [(ngModel)]="state" (ngModelChange)="fetch(1)" [attr.aria-label]="'admin.state' | transloco">
          <option value="">{{ 'admin.interpretations.all' | transloco }}</option>
          <option value="to_carry">{{ 'admin.interpretations.state.to_carry' | transloco }} ({{ counts.toCarry() }})</option>
          <option value="draft">{{ 'admin.drafts.drafts' | transloco }} ({{ counts.drafts() }})</option>
          <option value="validated">{{ 'admin.drafts.validated' | transloco }}</option>
          <option value="stale">{{ 'admin.translations.stale_filter' | transloco }} ({{ counts.translationsStale() }})</option>
        </select>
      </div>
      @if (!formShown()) { <p-button class="add-open" icon="pi pi-plus" [label]="'common.add' | transloco" (onClick)="adding.set(true)" /> }
      <p-button class="guide-open" size="small" severity="secondary" [text]="true" icon="pi pi-question-circle" [label]="'admin.guide.open' | transloco" (onClick)="guide.set(true)" />
    </div>
    <app-interpretations-guide [(visible)]="guide" />
    <app-interpretation-history [(note)]="historyOf" />
    @for (i of rows(); track i.id) {
      <article class="card" [class.card--done]="i.state === 'carried' || i.state === 'archived'">
        <div class="admin-row">
          <span class="muted">{{ i.version_label }} · {{ numbers(i) }}@if (i.origin) { · <span class="origin">{{ 'admin.interpretations.origin_of' | transloco: { origin: i.origin } }}</span>}</span>
          @if (severity[i.state]; as sev) { <p-tag class="state" [severity]="sev" [value]="'admin.interpretations.state.' + i.state | transloco" /> }
          @if (i.status === 'draft') { <p-tag class="draft" severity="info" [value]="'admin.drafts.badge.' + i.author | transloco" /> }
          @if (i.translation_stale) { <p-tag class="stale" severity="warn" [value]="'admin.translations.stale' | transloco" /> }
          @if (i.translations.length) {
            <span class="languages" [title]="'admin.translations.group' | transloco">
              @for (m of i.translations; track m.id; let last = $last) {
                <span class="lang" [class.lang--self]="m.id === i.id" [class.lang--draft]="m.status === 'draft'" [class.lang--stale]="m.translation_stale">{{ mark(m) }}</span>@if (!last) {<span aria-hidden="true"> · </span>}
              }
            </span>
          }
        </div>
        <p><strong>{{ i.title }}</strong></p>
        <p>{{ i.text }}</p>
        <div class="admin-row">
          @if (i.state === 'to_carry') {
            <p-button class="carry" size="small" icon="pi pi-arrow-right" [label]="'admin.interpretations.carry' | transloco" (onClick)="carry(i)" />
            <p-button class="archive" size="small" severity="secondary" [outlined]="true" icon="pi pi-inbox" [label]="'admin.interpretations.archive' | transloco" (onClick)="archive(i)" />
            @if (i.carried_to; as draft) {
              <p-button class="open-draft" size="small" severity="secondary" [text]="true" icon="pi pi-file-edit" [label]="'admin.interpretations.open_draft' | transloco" (onClick)="openDraft(draft)" />
            }
          }
          @if (i.status === 'validated' && i.state === 'current') {
            <p-button class="translate" size="small" severity="secondary" [text]="true" icon="pi pi-language" [label]="'admin.translations.translate' | transloco" [loading]="busy()" (onClick)="translate(i)" />
            <p-button class="bulk-open" size="small" severity="secondary" [text]="true" icon="pi pi-replay" [label]="'admin.bulk_replay.open' | transloco" (onClick)="openBulk(i)" />
          }
          @if (i.translation_stale && i.translated_from; as from) {
            <p-button class="repropose" size="small" severity="secondary" [outlined]="true" icon="pi pi-language" [label]="'admin.translations.repropose' | transloco" [loading]="busy()" (onClick)="repropose(from, i)" />
          }
          <p-button size="small" severity="secondary" [text]="true" icon="pi pi-pencil" [ariaLabel]="'common.edit' | transloco" (onClick)="edit(i)" />
          <p-button size="small" severity="danger" [text]="true" icon="pi pi-trash" [ariaLabel]="'common.delete' | transloco" (onClick)="remove(i)" />
          <p-button class="history" size="small" severity="secondary" [text]="true" icon="pi pi-history" [label]="'admin.interpretations.history' | transloco" (onClick)="historyOf.set(i)" />
        </div>
      </article>
    }
    @if (rows().length < count()) { <p-button severity="secondary" [label]="'admin.more' | transloco" (onClick)="fetch(page + 1)" /> }
  `,
  styleUrl: './admin.scss',
  styles: `
    .compare { display: grid; gap: 0.75rem; max-height: 28rem; overflow: auto; }
    .pair { padding: 0.5rem 0.75rem; border: 1px solid var(--border); border-radius: var(--radius); }
    .pair--changed { border-color: var(--warn); }
    .sides { display: grid; grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr)); gap: 0.75rem; }
    .sides p { margin: 0.25rem 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 0.85rem; }
    .suggestions { display: grid; gap: 0.25rem; margin: 0.25rem 0; font-size: 0.9rem; }
    .suggestion { display: flex; gap: 0.5rem; align-items: baseline; cursor: pointer; }
    .claude-update, .pending { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; margin: 0.5rem 0; }
    .references { padding: 0.5rem 0.75rem; border: 1px solid var(--border); border-radius: var(--radius); display: grid; gap: 0.25rem; justify-items: start; }
    .references ul { margin: 0; padding-left: 1.25rem; }
    .reference--none { color: var(--danger, inherit); }
    .reference--changed { font-weight: 600; }
    .translate-offer { align-items: center; margin-bottom: 0.75rem; }
    .translated { margin-bottom: 0.75rem; }
    .translated ul { margin: 0; padding-left: 1.25rem; }
    .missing { color: var(--warn, inherit); }
    .languages { font-size: 0.85rem; }
    .lang--self { font-weight: 600; }
    .lang--draft { font-style: italic; }
    .lang--stale { color: var(--warn, inherit); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InterpretationsComponent extends AdminPage {
  private readonly api = inject(AdminService);
  private readonly rules = inject(RulesService);
  protected readonly rows = signal<Interpretation[]>([]);
  protected readonly count = signal(0);
  protected readonly versions = signal<RuleVersion[]>([]);
  protected readonly version = signal<number | null>(null);
  protected readonly editing = signal<Interpretation | null>(null);
  /** The interpretation being carried over to the edition in force, and what it is compared with. */
  protected readonly carrying = signal<{ note: Interpretation; proposal: CarryProposal } | null>(null);
  protected readonly counts = inject(InterpretationCountsService);
  private readonly questionCounts = inject(QuestionCountsService);
  protected readonly severity = STATE_SEVERITY;
  /** The form is on a draft: « Valider » next to « Enregistrer le brouillon ». */
  protected readonly drafting = computed(() => this.editing()?.status === 'draft');
  /** « Ajouter » was clicked: the form is shown for a new interpretation. */
  protected readonly adding = signal(false);
  /** The form takes the top of the page only while in use. */
  protected readonly formShown = computed(
    () => this.adding() || !!this.editing() || !!this.carrying() || this.fromQuestion() !== null || this.fromReport() !== null,
  );
  /** The list's filter: an edition replaced, or a status. */
  protected state: '' | 'to_carry' | 'draft' | 'validated' | 'stale' = '';
  /** Just validated: its translations may be proposed. */
  protected readonly offer = signal<Interpretation | null>(null);
  /** What Claude proposed, version by version. */
  protected readonly translated = signal<Translation[] | null>(null);
  protected readonly mark = languageMark;
  /** Just validated, or asked from its card: the flagged questions it answers, to replay. */
  protected readonly bulkOf = signal<Interpretation | null>(null);
  private readonly articles = signal<Article[]>([]);
  protected readonly tree = computed(() => articleTree(this.articles()));
  /** The nodes ticked in the tree (a section has no article: never kept). */
  protected readonly picked = signal<TreeNode<Article>[]>([]);
  protected readonly chosen = computed(() =>
    (this.picked() ?? []).flatMap((n) => (n.data ? [n.data] : [])).sort((a, b) => this.order(a) - this.order(b)),
  );
  protected title = '';
  protected text = '';
  protected origin = '';
  protected page = 1;
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  /** The « Questions à traiter » row this form started from: saving marks it handled. */
  protected readonly fromQuestion = signal<number | null>(null);
  /** A report this form started from (`?feedback=`, links from the old « Signalements » page): saving marks it handled. */
  protected readonly fromReport = signal<number | null>(null);
  /** The articles to start on (a citation's, or the edited interpretation's), ticked once their version is loaded. */
  private start: number[] = [];
  /** « Comment ça marche ? » is open. */
  protected readonly guide = signal(false);
  /** The interpretation whose history is open. */
  protected readonly historyOf = signal<Interpretation | null>(null);
  /** The ids of the articles ticked in the tree. */
  protected readonly ticked = computed(() => new Set(this.chosen().map((a) => a.id)));
  /** Carrying over: the article numbers quoted in its text and what they become with the articles ticked. */
  protected readonly renumbering = computed(() => {
    const c = this.carrying();
    return c ? renumberings(c.proposal.references, c.proposal.articles, this.ticked()) : [];
  });
  /** An article of the old edition still there but changed: Claude may propose an update. */
  protected readonly rewritten = computed(() => !!this.carrying()?.proposal.articles.some((a) => a.new && a.changed));

  constructor() {
    super();
    const params = this.route.snapshot.queryParamMap;
    const question = Number(params.get('question'));
    const report = Number(params.get('feedback'));
    const drafted = Number(params.get('draft'));
    const asked = (params.get('text') ?? '').trim();
    const version = Number(params.get('version'));
    const article = Number(params.get('article'));
    if (article > 0) this.start = [article];
    if (question > 0) this.fromQuestion.set(question);
    if (report > 0) this.fromReport.set(report);
    if (asked) {
      this.adding.set(true);
      this.title = asked.length > TITLE_MAX ? `${asked.slice(0, TITLE_MAX - 1)}…` : asked;
      this.text = asked;
    }
    this.fetch(1);
    this.load(this.rules.rulesList(), (list) => {
      this.versions.set(list);
      if (drafted > 0) return;
      const first = list.find((v) => v.id === version) ?? list[0];
      if (first) this.pick(first.id);
    });
    // Claude's draft (« Faire rédiger par Claude »): open in the form, to edit and validate.
    if (drafted > 0) this.load(this.api.adminInterpretationsRetrieve({ id: drafted }), (draft) => this.edit(draft));
  }

  protected pick(id: number): void {
    this.version.set(id);
    this.articles.set([]);
    this.picked.set([]);
    this.load(this.rules.rulesRetrieve({ id }), (v) => {
      if (this.version() !== id) return;
      this.articles.set(v.articles);
      const start = this.start;
      this.start = [];
      this.picked.set(start.flatMap((pk) => findNode(this.tree(), String(pk)) ?? []));
    });
  }

  protected edit(i: Interpretation | null): void {
    this.carrying.set(null);
    this.adding.set(false);
    this.editing.set(i);
    this.title = i?.title ?? '';
    this.text = i?.text ?? '';
    this.origin = i?.origin ?? '';
    if (i) {
      // Its version's tree, its articles ticked.
      this.start = [...i.articles];
      this.pick(i.version);
    } else {
      this.picked.set([]);
    }
  }

  /** Its article numbers, in the rulebook's order. */
  protected numbers(i: Interpretation): string {
    return i.article_links.map((a) => a.number).join(', ');
  }

  private order(a: Article): number {
    return this.articles().indexOf(a);
  }

  /** `validate`: a draft is saved and validated in one go. */
  protected submit(validate = false): void {
    const body = { title: this.title.trim(), text: this.text.trim(), origin: this.origin.trim() };
    if (!body.title || !body.text) return;
    const editing = this.editing();
    const articles = this.chosen().map((a) => a.id);
    if (!articles.length) {
      this.errorKey.set('admin.interpretations.unknown_article');
      return;
    }
    const carrying = this.carrying();
    if (carrying) {
      const carry = { ...body, articles };
      this.save(this.api.adminInterpretationsCarry({ id: carrying.note.id, carry }), () => {
        this.edit(null);
        this.fetch(1);
        this.counts.refresh();
      });
      return;
    }
    if (validate && editing) {
      const patchedInterpretation = { ...body, articles };
      this.save(this.api.adminInterpretationsValidate({ id: editing.id, patchedInterpretation }), (validated) => {
        this.edit(null);
        // A translation (or one of a group) is not offered again: its group is done from the original.
        this.translated.set(null);
        this.offerTranslations(validated);
        this.bulkOf.set(validated);
        this.fetch(1);
        this.counts.refresh();
        // The answer it was drafted from is handled.
        this.questionCounts.refresh();
        // Out of the URL: a reload must not reopen it.
        void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
      });
      return;
    }
    const call = editing
      ? this.api.adminInterpretationsPartialUpdate({ id: editing.id, patchedInterpretation: { ...body, articles } })
      : this.api.adminInterpretationsCreate({ interpretation: { ...body, articles } as Interpretation });
    const question = editing ? null : this.fromQuestion();
    const report = editing ? null : this.fromReport();
    this.save(call, (saved) => {
      this.edit(null);
      this.fetch(1);
      // Written by the superadmin: validated at once.
      if (!editing) {
        this.translated.set(null);
        this.offerTranslations(saved);
      }
      if (question !== null) this.handled(question);
      if (report !== null) this.reportHandled(report);
    });
  }

  /** The question is answered by the new interpretation: off the « to do » list, and out of the URL. */
  private handled(question: number): void {
    this.fromQuestion.set(null);
    this.load(this.api.adminQuestionsPartialUpdate({ id: question, patchedQuestionGap: { handled: true } }), () => this.questionCounts.refresh());
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  /** The report is answered by the new interpretation. */
  private reportHandled(report: number): void {
    this.fromReport.set(null);
    this.load(this.api.adminFeedbackPartialUpdate({ id: report, patchedAdminFeedback: { handled: true } }), () => this.questionCounts.refresh());
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  /** The form on the edition in force, the same numbers (or close matches) ticked, the old and new texts compared. */
  protected carry(i: Interpretation): void {
    this.load(this.api.adminInterpretationsCarryProposal({ id: i.id }), (proposal) => {
      this.edit(null);
      this.carrying.set({ note: i, proposal });
      this.title = i.title;
      this.text = i.text;
      this.origin = i.origin ?? '';
      this.start = proposal.articles.flatMap((a) => (a.choice === null ? [] : [a.choice]));
      this.pick(proposal.target.id);
    });
  }

  /** A suggested article ticked or unticked, as in the tree. */
  protected tick(id: number, on: boolean): void {
    if (on) {
      const node = findNode(this.tree(), String(id));
      if (node && !this.ticked().has(id)) this.picked.update((list) => [...(list ?? []), node]);
    } else {
      this.picked.update((list) => (list ?? []).filter((n) => n.data?.id !== id));
    }
  }

  protected percent(similarity: number): number {
    return Math.round(similarity * 100);
  }

  /** Some quoted number would change. */
  protected renumberable(): boolean {
    return this.renumbering().some((r) => r.to !== null && r.to !== r.number);
  }

  /** « Mettre à jour les numéros »: in the title and text of the form, still to check and save. */
  protected applyRenumber(): void {
    const changes = this.renumbering();
    this.title = renumber(this.title, changes);
    this.text = renumber(this.text, changes);
  }

  /** Claude rewrites it for the articles ticked: a draft on the new edition, opened in the form. */
  protected proposeUpdate(): void {
    const carrying = this.carrying();
    if (!carrying) return;
    const articles = this.chosen().map((a) => a.id);
    if (!articles.length) {
      this.errorKey.set('admin.interpretations.unknown_article');
      return;
    }
    this.save(
      this.api.adminInterpretationsCarryDraft({ id: carrying.note.id, carryDraft: { articles } }),
      (draft) => {
        this.counts.refresh();
        this.fetch(1);
        this.edit(draft);
      },
      false,
    );
  }

  /** Claude's proposed copy, in the form to edit and validate. */
  protected openDraft(id: number): void {
    this.load(this.api.adminInterpretationsRetrieve({ id }), (draft) => this.edit(draft));
  }

  /** « Rejouer les questions signalées liées », above the list. */
  protected openBulk(i: Interpretation): void {
    this.bulkOf.set(i);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  /** Just validated, an original whose edition exists in other languages: offer Claude's translations. */
  private offerTranslations(note: Interpretation): void {
    const v = this.versions().find((x) => x.id === note.version);
    const others = !!v && this.versions().some((x) => x.source === v.source && x.edition === v.edition && x.language !== v.language);
    this.offer.set(note.translated_from === null && others ? note : null);
  }

  /** Claude's translations into the other languages of its edition: drafts, each to open and validate. */
  protected translate(i: Interpretation, versions?: number[]): void {
    this.save(
      this.api.adminInterpretationsTranslate({ id: i.id, translateRequest: versions ? { versions } : {} }),
      (list) => {
        this.offer.set(null);
        this.translated.set(list);
        this.fetch(1);
        this.counts.refresh();
      },
      false,
    );
  }

  /** A translation to review: Claude translates its original again, for its version only. */
  protected repropose(from: number, i: Interpretation): void {
    this.translate({ id: from } as Interpretation, [i.version]);
  }

  /** Done with it, without a copy. */
  protected archive(i: Interpretation): void {
    this.save(this.api.adminInterpretationsArchive({ id: i.id }), (updated) => {
      this.rows.update((list) => (this.state ? list.filter((r) => r.id !== updated.id) : list.map((r) => (r.id === updated.id ? updated : r))));
      this.count.update((n) => (this.state ? n - 1 : n));
      this.counts.refresh();
    });
  }

  protected remove(i: Interpretation): void {
    this.confirmDelete(i.title, () =>
      this.save(
        this.api.adminInterpretationsDestroy({ id: i.id }),
        () => {
          this.fetch(1);
          // A copy deleted: its original is to carry over again.
          this.counts.refresh();
        },
        false,
      ),
    );
  }

  protected fetch(page: number): void {
    this.page = page;
    const params: AdminInterpretationsListRequestParams = { page };
    if (this.state === 'to_carry') params.state = this.state;
    else if (this.state === 'stale') params.translation = 'stale';
    else if (this.state) params.status = this.state;
    this.load(this.api.adminInterpretationsList(params), (p) => {
      this.count.set(p.count);
      this.rows.update((list) => (page === 1 ? p.results : [...list, ...p.results]));
    });
  }
}
