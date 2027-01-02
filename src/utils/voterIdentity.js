/**
 * Browser-level anonymous deduplication key & lightweight UI cooldown helpers.
 *
 * IMPORTANT SECURITY NOTE:
 * The localStorage UUID stored here is strictly a browser-level convenience
 * to toggle/switch votes across reloads without accidental duplicate clicks.
 * It is NOT authentication, NOT identity verification, and NOT Sybil-resistant.
 *
 * Likewise, the 30-second client-side submission cooldown is UX friction only;
 * it does NOT prevent automated abuse or direct REST API calls.
 */

export const VOTER_KEY_STORAGE = 'knowsphere-voter-key';
export const LAST_SUBMIT_STORAGE = 'knowsphere-last-submit-at';
export const SUBMIT_COOLDOWN_MS = 30_000;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function generateUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toLowerCase();
  }

  // RFC 4122 v4 fallback for older environments without crypto.randomUUID
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const val = char === 'x' ? rand : (rand & 0x3) | 0x8;
    return val.toString(16);
  });
}

let inMemoryVoterKey = null;

export function getOrCreateVoterKey() {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const stored = window.localStorage.getItem(VOTER_KEY_STORAGE)?.trim().toLowerCase();
    if (stored && UUID_REGEX.test(stored)) {
      return stored;
    }

    const created = generateUuid();
    window.localStorage.setItem(VOTER_KEY_STORAGE, created);
    return created;
  } catch {
    // Restricted storage context: fall back to in-memory session key only.
    if (!inMemoryVoterKey) {
      inMemoryVoterKey = generateUuid();
    }
    return inMemoryVoterKey;
  }
}

export function getRemainingCooldownMs(nowMs = Date.now()) {
  if (typeof window === 'undefined') {
    return 0;
  }

  try {
    const raw = window.localStorage.getItem(LAST_SUBMIT_STORAGE);
    if (!raw) return 0;
    const lastSubmit = Number(raw);
    if (!Number.isFinite(lastSubmit) || lastSubmit <= 0) return 0;
    const elapsed = nowMs - lastSubmit;
    return elapsed >= SUBMIT_COOLDOWN_MS ? 0 : SUBMIT_COOLDOWN_MS - elapsed;
  } catch {
    return 0;
  }
}

export function recordSubmissionTimestamp(nowMs = Date.now()) {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    window.localStorage.setItem(LAST_SUBMIT_STORAGE, String(nowMs));
  } catch {
    // Ignore storage errors; cooldown is best-effort UX friction only.
  }
}
