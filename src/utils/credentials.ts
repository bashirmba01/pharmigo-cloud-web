// Round 12: credential field contract for cloud sync.
//
// ROOT CAUSE of the cross-host "password set nahi hai" dead-end: the
// backend strips plaintext credential fields (`password`, `pin`, ...)
// from every sync payload (backend auth.js stripCredentials) but keeps
// hashed variants (`passwordHash`, `pinHash`). The web app stored its
// salted hash in a field literally named `password`, so every synced
// snapshot lost the hash and a new host could never log in.
//
// Contract from now on:
// - The salted password hash lives in `passwordHash`; the PIN hash in
//   `pinHash`. Both sync to the cloud (hash only, never plaintext) so
//   cross-device login works.
// - The legacy `password` field is migrated into `passwordHash` on read
//   and is never written again.
// - Backup EXPORTS still redact every credential field (a backup file
//   on USB/email must not carry login hashes); restore keeps the live
//   stored credential instead of the redacted placeholder.

import { hashPassword, isHashedPassword } from './passwordHash.ts';

export const REDACTED = '__REDACTED__';

export interface CredentialRecord {
  id?: string;
  password?: string;
  passwordHash?: string;
  pinHash?: string;
  [key: string]: any;
}

/** Stored credential for login verification (hash or legacy value). */
export function getStoredPassword(record: CredentialRecord | null | undefined): string | undefined {
  if (!record) return undefined;
  const v = record.passwordHash || record.password;
  if (!v || v === REDACTED) return undefined;
  return v;
}

/** True when the account has no usable password (Set Password flow). */
export function isPasswordNotSet(record: CredentialRecord | null | undefined): boolean {
  return !getStoredPassword(record);
}

/**
 * Normalize a record for storage/sync: move any legacy `password`
 * value into `passwordHash` (hashing plaintext), drop `password`.
 * Blank incoming password keeps the previously stored hash.
 */
export function normalizeCredentialRecord<T extends CredentialRecord>(record: T, previous?: CredentialRecord | null): T {
  if (!record || typeof record !== 'object') return record;
  const out: CredentialRecord = { ...record };
  let hash = out.passwordHash && out.passwordHash !== REDACTED ? out.passwordHash : undefined;
  if (!hash && out.password && out.password !== REDACTED) {
    hash = isHashedPassword(out.password) ? out.password : hashPassword(out.password);
  }
  if (!hash && previous) {
    hash = getStoredPassword(previous);
  }
  delete out.password;
  if (hash) out.passwordHash = hash;
  else delete out.passwordHash;
  if (out.pinHash === REDACTED) delete out.pinHash;
  return out as T;
}

export function normalizeCredentialRows<T extends CredentialRecord>(rows: T[], previousRows?: CredentialRecord[] | null): T[] {
  if (!Array.isArray(rows)) return rows;
  const prevById = new Map((previousRows || []).map(r => [r.id, r]));
  return rows.map(r => normalizeCredentialRecord(r, r?.id ? prevById.get(r.id) : undefined));
}

/** True when a row still carries a legacy `password` key. */
export function hasLegacyCredentialField(rows: any): boolean {
  return Array.isArray(rows) && rows.some(r => r && typeof r === 'object' && 'password' in r);
}

/**
 * Sync payload preparation: credential hashes MUST travel with the
 * snapshot (passwordHash/pinHash) or cross-device login breaks. Only
 * the legacy plaintext-named field is removed (by normalization).
 */
export function prepareRowsForSync<T extends CredentialRecord>(rows: T[]): T[] {
  return normalizeCredentialRows(rows);
}

/** Backup export: redact every credential field, hashes included. */
export function redactCredentialsForBackup(rows: any): any {
  if (!Array.isArray(rows)) return rows;
  return rows.map(r => {
    if (!r || typeof r !== 'object') return r;
    const out = { ...r };
    for (const k of ['password', 'passwordHash', 'pinHash']) {
      if (k in out) out[k] = REDACTED;
    }
    return out;
  });
}

/**
 * Backup restore: a redacted placeholder must never overwrite a real
 * stored credential; when no live credential exists the field is
 * dropped (account lands in the Set Password flow, not a dead-end).
 */
export function mergeRedactedCredentials(incoming: any, current: CredentialRecord[] | null | undefined): any {
  if (!Array.isArray(incoming)) return incoming;
  return incoming.map((r: any) => {
    if (!r || typeof r !== 'object') return r;
    const out = { ...r };
    const cur = (current || []).find((c: any) => c.id === r.id);
    for (const k of ['password', 'passwordHash', 'pinHash']) {
      if (out[k] === REDACTED) {
        const live = k === 'pinHash' ? cur?.pinHash : getStoredPassword(cur);
        if (k === 'password') delete out.password;
        else if (live) out[k] = live;
        else delete out[k];
      }
    }
    return out;
  });
}
