import { SLACK, atBottom, keyboardInset } from './follow';

describe('keyboardInset', () => {
  it('is zero without a visual viewport, or when the page shrinks itself', () => {
    expect(keyboardInset({ innerHeight: 844 })).toBe(0);
    expect(keyboardInset({ innerHeight: 500, visualViewport: { height: 500, offsetTop: 0 } })).toBe(0);
  });

  it('is the height the keyboard hides (iOS)', () => {
    expect(keyboardInset({ innerHeight: 844, visualViewport: { height: 508, offsetTop: 0 } })).toBe(336);
  });

  it('counts a visual viewport panned down', () => {
    expect(keyboardInset({ innerHeight: 844, visualViewport: { height: 508, offsetTop: 100 } })).toBe(236);
  });

  it('is never negative (pinch-zoomed page)', () => {
    expect(keyboardInset({ innerHeight: 844, visualViewport: { height: 400, offsetTop: 600 } })).toBe(0);
  });
});

describe('atBottom', () => {
  const phone = { innerHeight: 844 };

  it('follows a reader who sees the end', () => {
    expect(atBottom(800, phone)).toBe(true);
    expect(atBottom(844 + SLACK, phone)).toBe(true);
  });

  it('leaves a reader who scrolled up', () => {
    expect(atBottom(844 + SLACK + 1, phone)).toBe(false);
    expect(atBottom(3000, phone)).toBe(false);
  });

  it('does not count what the keyboard hides as seen', () => {
    const typing = { innerHeight: 844, visualViewport: { height: 508, offsetTop: 0 } };
    expect(atBottom(800, typing)).toBe(false);
    expect(atBottom(560, typing)).toBe(true);
  });
});
