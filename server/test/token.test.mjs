import test from 'node:test';
import assert from 'node:assert/strict';
import { issueSessionToken, verifySessionToken, newSessionId } from '../src/session-token.mjs';
import { SlidingWindowLimiter } from '../src/rate-limit.mjs';

test('session token signs, verifies, rejects tamper and expiry', () => {
  const secret = 's'.repeat(40);
  const { token, claims } = issueSessionToken(secret, { sessionId: newSessionId(), ttlMs: 1000, now: 5000 });
  assert.equal(claims.exp, 6000);
  const verified = verifySessionToken(token, secret, { now: 5500 });
  assert.equal(verified.sid, claims.sid);
  assert.equal(verifySessionToken(token, secret, { now: 6001 }), null);
  assert.equal(verifySessionToken(token + 'x', secret, { now: 5500 }), null);
  assert.equal(verifySessionToken(token, 'x'.repeat(40), { now: 5500 }), null);
  assert.equal(verifySessionToken('', secret, { now: 5500 }), null);
});

test('sliding window limiter enforces limit and resets with time', () => {
  let now = 1000;
  const limiter = new SlidingWindowLimiter({ limit: 2, windowMs: 1000, now: () => now });
  assert.equal(limiter.acquire('a'), true);
  now = 1100; assert.equal(limiter.acquire('a'), true);
  now = 1200; assert.equal(limiter.acquire('a'), false);
  assert.equal(limiter.acquire('b'), true);
  now = 2101; assert.equal(limiter.acquire('a'), true);
});
