import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API, featureTestProviders } from '../../../testing/feature-test.testing';
import { AskEvent, AskStream, parseFrames } from './ask-stream';

const START = 'event: start\ndata: {"conversation": 7}\n\n';
const DELTA = 'event: delta\ndata: {"text": "Oui"}\n\n';
const DONE = 'event: done\ndata: {"message": {"id": 3}}\n\n';

describe('parseFrames', () => {
  it('keeps an unfinished frame for later', () => {
    const { events, consumed } = parseFrames(START + 'event: delta\nda');
    expect(events).toEqual([{ kind: 'start', conversation: 7 }]);
    expect(consumed).toBe(START.length);
  });
});

describe('AskStream', () => {
  function ask() {
    TestBed.configureTestingModule({ providers: featureTestProviders() });
    const got: AskEvent[] = [];
    let error: unknown;
    let completed = false;
    TestBed.inject(AskStream)
      .ask('q', 7)
      .subscribe({ next: (e) => got.push(e), error: (e: unknown) => (error = e), complete: () => (completed = true) });
    const req = TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/api/v1/ask/'));
    return { req, got, error: () => error, completed: () => completed };
  }

  it('gives each event once, as it arrives', () => {
    const { req, got, completed } = ask();
    expect(req.request.body).toEqual({ question: 'q', conversation: 7 });
    expect(req.request.headers.get('Accept')).toContain('*/*'); // the API renders JSON only
    const progress = (partialText: string) =>
      req.event({ type: HttpEventType.DownloadProgress, loaded: 1, partialText } as never);
    progress(START + DELTA.slice(0, 9));
    expect(got.map((e) => e.kind)).toEqual(['start']);
    progress(START + DELTA);
    req.flush(START + DELTA + DONE);
    expect(got.map((e) => e.kind)).toEqual(['start', 'delta', 'done']);
    expect(completed()).toBe(true);
  });

  it('fails when the stream stops without an ending', () => {
    const { req, error } = ask();
    req.flush(START + DELTA);
    expect(error()).toBeInstanceOf(Error);
  });

  it('reads the error code of a refusal', () => {
    const { req, error } = ask();
    req.flush('{"code": "throttled"}', { status: 429, statusText: 'x' });
    expect((error() as HttpErrorResponse).error).toEqual({ code: 'throttled' });
  });
});
