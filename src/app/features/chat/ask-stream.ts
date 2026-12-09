import { HttpClient, HttpDownloadProgressEvent, HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import type { Message } from '../../api';
import { runtimeConfig } from '../../core/runtime-config';

export type AskEvent =
  | { kind: 'start'; conversation: number }
  | { kind: 'delta'; text: string }
  | { kind: 'done'; message: Message }
  | { kind: 'error'; code: string };

/** The complete server-sent events of `text`, and how much of it they take. */
export function parseFrames(text: string): { events: AskEvent[]; consumed: number } {
  const events: AskEvent[] = [];
  let consumed = 0;
  for (let end = text.indexOf('\n\n'); end >= 0; end = text.indexOf('\n\n', consumed)) {
    const lines = text.slice(consumed, end).split('\n');
    consumed = end + 2;
    const kind = lines.find((l) => l.startsWith('event: '))?.slice(7);
    const data = lines.find((l) => l.startsWith('data: '))?.slice(6);
    if (kind && data) events.push({ ...JSON.parse(data), kind } as AskEvent);
  }
  return { events, consumed };
}

/** A non-200 answer is JSON, but this call asks for text: parse it for `apiErrorKey`. */
function withJsonBody(err: unknown): unknown {
  if (!(err instanceof HttpErrorResponse) || typeof err.error !== 'string') return err;
  try {
    const { status, statusText, headers } = err;
    return new HttpErrorResponse({ error: JSON.parse(err.error), status, statusText, headers, url: err.url ?? undefined });
  } catch {
    return err;
  }
}

/**
 * `POST ask/`, read while it arrives. Through HttpClient (XHR, `partialText`) rather
 * than fetch, so the auth interceptor attaches and refreshes the token as everywhere.
 * Unsubscribing aborts the request.
 */
@Injectable({ providedIn: 'root' })
export class AskStream {
  private readonly http = inject(HttpClient);

  ask(question: string, conversation: number | null): Observable<AskEvent> {
    return new Observable((out) => {
      let read = 0;
      let ended = false;
      const feed = (text: string): void => {
        const { events, consumed } = parseFrames(text.slice(read));
        read += consumed;
        for (const event of events) {
          ended ||= event.kind === 'done' || event.kind === 'error';
          out.next(event);
        }
      };
      return this.http
        .post(
          `${runtimeConfig().apiBaseUrl}/api/v1/ask/`,
          conversation === null ? { question } : { question, conversation },
          { observe: 'events', responseType: 'text', reportProgress: true, headers: { Accept: 'text/event-stream, */*' } },
        )
        .subscribe({
          next: (event) => {
            if (event.type === HttpEventType.DownloadProgress) feed((event as HttpDownloadProgressEvent).partialText ?? '');
            else if (event.type === HttpEventType.Response) feed(event.body ?? '');
          },
          error: (err: unknown) => out.error(withJsonBody(err)),
          complete: () => (ended ? out.complete() : out.error(new Error('stream cut'))),
        });
    });
  }
}
