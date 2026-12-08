import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';

import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

/** `/chat`: the questions (skeleton). */
@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [TranslocoPipe, EmptyStateComponent, PageHeaderComponent],
  template: `
    <app-page-header [title]="'chrome.nav.chat' | transloco" icon="pi-comments" />
    <app-empty-state icon="comments" [title]="'chat.empty_title' | transloco" [subtitle]="'chat.empty_subtitle' | transloco" />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatComponent {}
