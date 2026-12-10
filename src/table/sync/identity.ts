import { useSyncExternalStore } from 'react';

/**
 * Who a change is recorded as.
 *
 * Roadmap item 27 replaces the free-text "who" with a provider seam: today the
 * local provider keeps the display name this browser has always used, and a
 * server-backed session can be plugged in with `configureIdentityProvider`
 * without touching the edit path, the log or its storage. A verified identity
 * is shown read-only in the log dialog; a local one stays editable, because it
 * is still only a label in this browser.
 */

export interface TableIdentity {
  /** Stable id stamped on entries; `local` until a session supplies one. */
  id: string;
  /** Display name shown in the log. */
  label: string;
  /** True when a session vouches for the id, false for a local display name. */
  verified: boolean;
}

export interface IdentityProvider {
  get(): TableIdentity;
  /** Optional; lets the provider push identity changes into the UI. */
  subscribe?(listener: () => void): () => void;
}

const LOCAL_IDENTITY_ID = 'local';
const DEFAULT_IDENTITY_LABEL = 'Local user';

const IDENTITY_KEY = 'variant-pricing-table.identity.v1';
/** The pre-item-27 key; read once so existing names survive the upgrade. */
const LEGACY_ACTOR_KEY = 'variant-pricing-table.audit-actor.v1';
const MAX_LABEL = 80;
const MAX_ID = 128;

/** Control characters would break the log's one-line cells. */
function cleanLabel(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, MAX_LABEL);
}

/**
 * Provider ids are opaque — an OIDC subject can look like
 * `google-oauth2|1029384756`, `auth0|abc`, or base64 with `+/=` — so they are
 * kept verbatim. Only blank ids or ones containing whitespace are unusable.
 */
function cleanId(value: unknown): string {
  if (typeof value !== 'string') return '';
  const id = value.trim();
  if (id === '' || /[\s\u0000-\u001f\u007f]/.test(id)) return '';
  return id.slice(0, MAX_ID);
}

let provider: IdentityProvider | null = null;
let unsubscribeProvider: (() => void) | null = null;
let version = 0;
const listeners = new Set<() => void>();

function emit(): void {
  version += 1;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readStoredLabel(): string {
  if (typeof window === 'undefined') return '';
  try {
    const current = window.localStorage.getItem(IDENTITY_KEY);
    if (current !== null) return cleanLabel(current);
    return cleanLabel(window.localStorage.getItem(LEGACY_ACTOR_KEY) ?? '');
  } catch {
    return '';
  }
}

/** The provider's identity when it is usable, otherwise the local one. */
export function getIdentity(): TableIdentity {
  if (provider) {
    try {
      const supplied = provider.get();
      const id = cleanId(supplied?.id);
      const label = cleanLabel(supplied?.label);
      // A provider with no usable id or label is a broken session, not an
      // identity: fall back rather than stamping anonymous entries as verified.
      if (id && label) {
        return { id, label, verified: supplied?.verified === true };
      }
    } catch {
      // A broken provider must not break the edit path; fall back to local.
    }
  }
  return {
    id: LOCAL_IDENTITY_ID,
    label: readStoredLabel() || DEFAULT_IDENTITY_LABEL,
    verified: false,
  };
}

/** Sets the label new entries are stamped with (this browser only). */
export function setLocalDisplayName(name: string): void {
  if (typeof window === 'undefined') return;
  const label = cleanLabel(name);
  try {
    if (label === '') {
      window.localStorage.removeItem(IDENTITY_KEY);
      window.localStorage.removeItem(LEGACY_ACTOR_KEY);
    } else {
      window.localStorage.setItem(IDENTITY_KEY, label);
    }
  } catch {
    // Private mode or disabled storage: the label falls back to the default.
  }
  emit();
}

/**
 * Plugs in a session-backed identity. `null` returns to the local display name.
 * The previous provider's subscription is dropped.
 */
export function configureIdentityProvider(
  next: IdentityProvider | null,
): void {
  unsubscribeProvider?.();
  unsubscribeProvider = null;
  provider = next;
  if (next?.subscribe) {
    unsubscribeProvider = next.subscribe(emit);
  }
  emit();
}

/** The identity stamped on new entries; re-renders when it changes. */
export function useIdentity(): TableIdentity {
  useSyncExternalStore(
    subscribe,
    () => version,
    () => version,
  );
  return getIdentity();
}
