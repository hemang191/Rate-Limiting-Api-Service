const { expect } = require('chai');
const sinon = require('sinon');

describe('Store - checkRateLimit', () => {
  let checkRateLimit, getStats, _reset;
  let clock;

  beforeEach(() => {
    clock = sinon.useFakeTimers(Date.now());
    ({ checkRateLimit, getStats, _reset } = require('../src/store'));
    _reset();
  });

  afterEach(() => {
    clock.restore();
  });

  it('allows the first 5 requests', () => {
    for (let i = 0; i < 5; i++) {
      expect(checkRateLimit('alice').allowed).to.be.true;
    }
  });

  it('blocks the 6th request within the same window', () => {
    for (let i = 0; i < 5; i++) checkRateLimit('alice');
    const result = checkRateLimit('alice');
    expect(result.allowed).to.be.false;
    expect(result.remaining).to.equal(0);
  });

  it('remaining count decrements with each allowed request', () => {
    expect(checkRateLimit('alice').remaining).to.equal(4);
    expect(checkRateLimit('alice').remaining).to.equal(3);
    expect(checkRateLimit('alice').remaining).to.equal(2);
  });

  it('returns positive retryAfterMs when blocked', () => {
    for (let i = 0; i < 5; i++) checkRateLimit('alice');
    const { retryAfterMs } = checkRateLimit('alice');
    expect(retryAfterMs).to.be.greaterThan(0);
  });

  it('sliding window — allows request once oldest timestamp exits the 60s window', () => {
    for (let i = 0; i < 5; i++) checkRateLimit('alice');
    expect(checkRateLimit('alice').allowed).to.be.false;

    clock.tick(61 * 1000); // move time forward 61 seconds

    expect(checkRateLimit('alice').allowed).to.be.true;
  });

  it('sliding window — still blocks if only partial window has passed', () => {
    for (let i = 0; i < 5; i++) checkRateLimit('alice');

    clock.tick(30 * 1000); // only 30s passed — oldest request still in window

    expect(checkRateLimit('alice').allowed).to.be.false;
  });

  it('different users have independent rate limit counters', () => {
    for (let i = 0; i < 5; i++) checkRateLimit('alice');
    expect(checkRateLimit('alice').allowed).to.be.false;
    expect(checkRateLimit('bob').allowed).to.be.true;
  });

  it('increments totalRequests only for allowed requests', () => {
    for (let i = 0; i < 5; i++) checkRateLimit('alice');
    checkRateLimit('alice'); // blocked

    const stats = getStats();
    expect(stats['alice'].totalRequests).to.equal(5);
    expect(stats['alice'].blockedRequests).to.equal(1);
  });

  it('getStats reflects current window count correctly', () => {
    checkRateLimit('alice');
    checkRateLimit('alice');

    const stats = getStats();
    expect(stats['alice'].currentWindowCount).to.equal(2);
    expect(stats['alice'].remainingInWindow).to.equal(3);
  });

  it('getStats shows 0 currentWindowCount after window expires', () => {
    checkRateLimit('alice');
    clock.tick(61 * 1000);

    const stats = getStats();
    expect(stats['alice'].currentWindowCount).to.equal(0);
    expect(stats['alice'].remainingInWindow).to.equal(5);
  });
});
