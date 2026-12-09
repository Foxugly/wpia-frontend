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

import { AdminInterpretationsListRequestParams, AdminService, Article, CarryProposal, Interpretation, RuleVersion, RulesService } from '../../api';
import { AdminPage } from './admin-page';
import { InterpretationCountsService } from './interpretation-counts.service';

/** The longest title the API takes. */
const TITLE_MAX = 200;

/** The tag of each state but `current`. */
const STATE_SEVERITY: Record<string, 'warn' | 'success' | 'secondary'> = { to_carry: 'warn', carried: 'success', archived: 'secondary' };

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
  imports: [FormsModule, TranslocoPipe, ButtonModule, InputTextModule, MessageModule, TagModule, TextareaModule, TreeSelectModule],
  template: `
    @if (errorKey(); as key) { <p-message severity="error" [text]="key | transloco" role="alert" /> }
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
              <div class="sides">
                <div><span class="muted">{{ c.note.version_label }}</span><p class="old">@if (a.old.title) { <strong>{{ a.old.title }}</strong><br /> }{{ a.old.text }}</p></div>
                <div><span class="muted">{{ c.proposal.target.label }}</span>
                  @if (a.new; as n) { <p class="new">@if (n.title) { <strong>{{ n.title }}</strong><br /> }{{ n.text }}</p> } @else { <p class="new muted">{{ 'admin.interpretations.missing_help' | transloco }}</p> }
                </div>
              </div>
            </section>
          }
        </div>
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
      <label for="i-origin">{{ 'admin.interpretations.origin' | transloco }}</label>
      <input pInputText id="i-origin" name="origin" [(ngModel)]="origin" />
      <div class="admin-row">
        <p-button type="submit" [icon]="drafting() ? 'pi pi-save' : 'pi pi-check'" [severity]="drafting() ? 'secondary' : undefined" [label]="(drafting() ? 'admin.drafts.keep' : 'common.save') | transloco" [loading]="busy()" />
        @if (drafting()) { <p-button class="validate" icon="pi pi-check" [label]="'admin.drafts.validate' | transloco" [loading]="busy()" (onClick)="submit(true)" /> }
        @if (editing() || carrying()) { <p-button severity="secondary" [text]="true" [label]="'common.cancel' | transloco" (onClick)="edit(null)" /> }
      </div>
    </form>
    <div class="admin-toolbar">
      <div class="admin-filters">
        <select class="state-filter" name="state" [(ngModel)]="state" (ngModelChange)="fetch(1)" [attr.aria-label]="'admin.state' | transloco">
          <option value="">{{ 'admin.interpretations.all' | transloco }}</option>
          <option value="to_carry">{{ 'admin.interpretations.state.to_carry' | transloco }} ({{ counts.toCarry() }})</option>
          <option value="draft">{{ 'admin.drafts.drafts' | transloco }} ({{ counts.drafts() }})</option>
          <option value="validated">{{ 'admin.drafts.validated' | transloco }}</option>
        </select>
      </div>
    </div>
    @for (i of rows(); track i.id) {
      <article class="card" [class.card--done]="i.state === 'carried' || i.state === 'archived'">
        <div class="admin-row">
          <span class="muted">{{ i.version_label }} · {{ numbers(i) }} {{ i.origin }}</span>
          @if (severity[i.state]; as sev) { <p-tag class="state" [severity]="sev" [value]="'admin.interpretations.state.' + i.state | transloco" /> }
          @if (i.status === 'draft') { <p-tag class="draft" severity="info" [value]="'admin.drafts.badge.' + i.author | transloco" /> }
        </div>
        <p><strong>{{ i.title }}</strong></p>
        <p>{{ i.text }}</p>
        <div class="admin-row">
          @if (i.state === 'to_carry') {
            <p-button class="carry" size="small" icon="pi pi-arrow-right" [label]="'admin.interpretations.carry' | transloco" (onClick)="carry(i)" />
            <p-button class="archive" size="small" severity="secondary" [outlined]="true" icon="pi pi-inbox" [label]="'admin.interpretations.archive' | transloco" (onClick)="archive(i)" />
          }
          <p-button size="small" severity="secondary" [text]="true" icon="pi pi-pencil" [ariaLabel]="'common.edit' | transloco" (onClick)="edit(i)" />
          <p-button size="small" severity="danger" [text]="true" icon="pi pi-trash" [ariaLabel]="'common.delete' | transloco" (onClick)="remove(i)" />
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
  protected readonly severity = STATE_SEVERITY;
  /** The form is on a draft: « Valider » next to « Enregistrer le brouillon ». */
  protected readonly drafting = computed(() => this.editing()?.status === 'draft');
  /** The list's filter: an edition replaced, or a status. */
  protected state: '' | 'to_carry' | 'draft' | 'validated' = '';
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
  /** The « Signalements » report this form started from: saving marks it handled. */
  protected readonly fromReport = signal<number | null>(null);
  /** The articles to start on (a citation's, or the edited interpretation's), ticked once their version is loaded. */
  private start: number[] = [];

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
    // Claude's draft (« Proposer une interprétation »): open in the form, to edit and validate.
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
      this.save(this.api.adminInterpretationsValidate({ id: editing.id, patchedInterpretation }), () => {
        this.edit(null);
        this.fetch(1);
        this.counts.refresh();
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
    this.save(call, () => {
      this.edit(null);
      this.fetch(1);
      if (question !== null) this.handled(question);
      if (report !== null) this.reportHandled(report);
    });
  }

  /** The question is answered by the new interpretation: off the « to do » list, and out of the URL. */
  private handled(question: number): void {
    this.fromQuestion.set(null);
    this.load(this.api.adminQuestionsPartialUpdate({ id: question, patchedQuestionGap: { handled: true } }), () => undefined);
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  /** The report is answered by the new interpretation. */
  private reportHandled(report: number): void {
    this.fromReport.set(null);
    this.load(this.api.adminFeedbackPartialUpdate({ id: report, patchedAdminFeedback: { handled: true } }), () => undefined);
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  /** The form on the edition in force, the same numbers ticked, the old and new texts compared. */
  protected carry(i: Interpretation): void {
    this.load(this.api.adminInterpretationsCarryProposal({ id: i.id }), (proposal) => {
      this.edit(null);
      this.carrying.set({ note: i, proposal });
      this.title = i.title;
      this.text = i.text;
      this.origin = i.origin ?? '';
      this.start = proposal.articles.flatMap((a) => (a.new ? [a.new.id] : []));
      this.pick(proposal.target.id);
    });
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
    else if (this.state) params.status = this.state;
    this.load(this.api.adminInterpretationsList(params), (p) => {
      this.count.set(p.count);
      this.rows.update((list) => (page === 1 ? p.results : [...list, ...p.results]));
    });
  }
}
