import { HttpErrorResponse } from '@angular/common/http';
import { Directive, inject, signal } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';
import { Observable } from 'rxjs';

import { apiErrorKey } from '../../shared/errors/api-errors';

/** The server's reason when it refuses a file, else null. */
function fileRefusal(err: unknown): string | null {
  if (!(err instanceof HttpErrorResponse) || err.error?.code !== 'invalid_file') return null;
  const detail: unknown = err.error.detail;
  return typeof detail === 'string' && detail ? detail : null;
}

/** What every administration page does: call, show the error, say « saved », confirm. */
@Directive()
export abstract class AdminPage {
  private readonly toast = inject(MessageService);
  private readonly i18n = inject(TranslocoService);
  private readonly confirmation = inject(ConfirmationService);

  protected readonly errorKey = signal<string | null>(null);
  /** Why a file was refused: the parser's own words, for the administrator. */
  protected readonly errorDetail = signal<string | null>(null);
  protected readonly busy = signal(false);

  protected load<T>(call: Observable<T>, next: (value: T) => void): void {
    call.subscribe({ next, error: (err: unknown) => this.errorKey.set(apiErrorKey(err)) });
  }

  protected save<T>(call: Observable<T>, next: (value: T) => void, saved = true): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.errorKey.set(null);
    this.errorDetail.set(null);
    call.subscribe({
      next: (value) => {
        this.busy.set(false);
        next(value);
        if (saved) this.toast.add({ severity: 'success', summary: this.i18n.translate('common.saved'), life: 2000 });
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.errorKey.set(apiErrorKey(err));
        this.errorDetail.set(fileRefusal(err));
      },
    });
  }

  protected confirmDelete(name: string, accept: () => void): void {
    this.confirmation.confirm({
      header: name,
      message: this.i18n.translate('admin.delete_confirm'),
      acceptLabel: this.i18n.translate('common.delete'),
      rejectLabel: this.i18n.translate('common.cancel'),
      accept,
    });
  }
}
