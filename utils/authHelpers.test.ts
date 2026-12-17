import test from 'node:test';
import assert from 'node:assert/strict';
import {
  consumeGoogleRedirectPending,
  formatAuthErrorMessage,
  GOOGLE_REDIRECT_MAX_AGE_MS,
  GOOGLE_REDIRECT_PENDING_KEY,
  markGoogleRedirectPending,
  resolveGoogleRedirectOutcome,
} from './authHelpers.ts';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

test('markGoogleRedirectPending and consumeGoogleRedirectPending manage TTL flag cleanly', () => {
  const storage = createMemoryStorage();
  markGoogleRedirectPending(storage, 1_000_000);
  assert.equal(storage.getItem(GOOGLE_REDIRECT_PENDING_KEY), '1000000');

  // Consuming within TTL succeeds and removes key immediately
  assert.equal(consumeGoogleRedirectPending(storage, 1_060_000), true);
  assert.equal(storage.getItem(GOOGLE_REDIRECT_PENDING_KEY), null);
  assert.equal(consumeGoogleRedirectPending(storage, 1_060_000), false);

  // Expired pending marker returns false
  markGoogleRedirectPending(storage, 1_000_000);
  assert.equal(consumeGoogleRedirectPending(storage, 1_000_000 + GOOGLE_REDIRECT_MAX_AGE_MS + 1), false);
});

test('resolveGoogleRedirectOutcome detects cross-origin bounce when redirect returns empty without currentUser', () => {
  const outcome = resolveGoogleRedirectOutcome({
    redirectUser: null,
    hasCurrentUser: false,
    pendingRedirectWasSet: true,
  });
  assert.equal(outcome.user, null);
  assert.equal(outcome.errorCode, 'auth/redirect-state-lost');
  assert.equal(outcome.bouncedCrossOrigin, true);
});

test('resolveGoogleRedirectOutcome does not trigger bounce error when user was restored by onAuthStateChanged', () => {
  const outcome = resolveGoogleRedirectOutcome({
    redirectUser: null,
    hasCurrentUser: true,
    pendingRedirectWasSet: true,
  });
  assert.equal(outcome.user, null);
  assert.equal(outcome.errorCode, null);
  assert.equal(outcome.bouncedCrossOrigin, false);
});

test('resolveGoogleRedirectOutcome returns signed-in user when redirectUser is present', () => {
  const fakeUser = { email: 'secretaryilada1425@gmail.com' };
  const outcome = resolveGoogleRedirectOutcome({
    redirectUser: fakeUser,
    hasCurrentUser: true,
    pendingRedirectWasSet: true,
  });
  assert.deepEqual(outcome, {
    user: fakeUser,
    errorCode: null,
    errorMessage: null,
    bouncedCrossOrigin: false,
  });
});

test('resolveGoogleRedirectOutcome propagates explicit Firebase redirect errors', () => {
  const outcome = resolveGoogleRedirectOutcome({
    redirectUser: null,
    hasCurrentUser: false,
    pendingRedirectWasSet: true,
    errorCode: 'auth/unauthorized-domain',
    errorMessage: 'Unauthorized domain',
  });
  assert.equal(outcome.errorCode, 'auth/unauthorized-domain');
  assert.equal(outcome.errorMessage, 'Unauthorized domain');
  assert.equal(outcome.bouncedCrossOrigin, false);
});

test('formatAuthErrorMessage provides Marathi actionable messages for Google and Email/Password errors', () => {
  assert.match(formatAuthErrorMessage('auth/popup-blocked'), /Always allow pop-ups/);
  assert.match(formatAuthErrorMessage('auth/redirect-state-lost'), /Tracking Prevention/);
  assert.match(
    formatAuthErrorMessage('auth/operation-not-allowed', null, 'email'),
    /Email\/Password/
  );
  assert.match(
    formatAuthErrorMessage('auth/operation-not-allowed', null, 'google'),
    /Google Sign-In/
  );
  assert.equal(
    formatAuthErrorMessage('auth/custom', 'Custom message'),
    'Custom message'
  );
});
