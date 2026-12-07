// The app PIN, the fingerprint (where the device has one), and password-protected backups.
// What this protects: sensitive actions in the app, and backup files that leave the device.
// What it does not: the book in this browser's storage is not encrypted (see docs/PRIVACY.md).
import { useSyncExternalStore } from 'react';

export interface LockSettings {
  pinHash: string;     // PBKDF2-SHA-256 of the PIN
  salt: string;
  rounds: number;
  credentialId?: string; // a fingerprint or face registered on this device (WebAuthn)
  onOpen?: boolean;      // ask when the app opens, and after 5 minutes in the background
}

const enc = new TextEncoder();
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const ROUNDS = 200_000;

async function derive(secret: string, salt: Uint8Array, rounds: number, usage: 'bits' | 'key'): Promise<ArrayBuffer | CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, usage === 'bits' ? ['deriveBits'] : ['deriveKey']);
  const params = { name: 'PBKDF2', salt, iterations: rounds, hash: 'SHA-256' };
  return usage === 'bits'
    ? crypto.subtle.deriveBits(params, base, 256)
    : crypto.subtle.deriveKey(params, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export const validPin = (pin: string) => /^\d{4,8}$/.test(pin);

export async function makeLock(pin: string, keep: Partial<LockSettings> = {}): Promise<LockSettings> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(pin, salt, ROUNDS, 'bits') as ArrayBuffer;
  return { ...keep, pinHash: b64(hash), salt: b64(salt), rounds: ROUNDS };
}

export async function pinMatches(lock: LockSettings, pin: string): Promise<boolean> {
  const hash = b64(await derive(pin, unb64(lock.salt), lock.rounds, 'bits') as ArrayBuffer);
  let diff = hash.length ^ lock.pinHash.length; // compared in full, whatever the first difference
  for (let i = 0; i < Math.max(hash.length, lock.pinHash.length); i++) diff |= (hash.charCodeAt(i) || 0) ^ (lock.pinHash.charCodeAt(i) || 0);
  return diff === 0;
}

// ---------------- fingerprint ----------------
export const fingerprintPossible = async () =>
  typeof PublicKeyCredential !== 'undefined' && !!(await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable?.().catch(() => false));

/** Registers this device's fingerprint (or face, or screen lock). Returns its id. */
export async function addFingerprint(): Promise<string> {
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Zubaani' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'shop', displayName: 'Shop' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000,
    },
  }) as PublicKeyCredential | null;
  if (!cred) throw new Error('cancelled');
  return b64(cred.rawId);
}

/** Asks the device to check the fingerprint. (A local check: there is no server to send a signature to.) */
export async function checkFingerprint(credentialId: string): Promise<boolean> {
  try {
    const got = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: 'public-key', id: unb64(credentialId) }],
        userVerification: 'required',
        timeout: 60000,
      },
    }) as PublicKeyCredential | null;
    return !!got && b64(got.rawId) === credentialId && !!((got.response as AuthenticatorAssertionResponse).authenticatorData.byteLength);
  } catch { return false; }
}

// ---------------- password-protected backups ----------------
export interface SealedBackup { zubaani: 'sealed-backup'; v: 1; salt: string; iv: string; rounds: number; data: string }

export async function sealBackup(text: string, password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(password, salt, ROUNDS, 'key') as CryptoKey;
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text));
  const box: SealedBackup = { zubaani: 'sealed-backup', v: 1, salt: b64(salt), iv: b64(iv), rounds: ROUNDS, data: b64(data) };
  return JSON.stringify(box);
}

export const isSealed = (text: string) => { try { return JSON.parse(text)?.zubaani === 'sealed-backup'; } catch { return false; } };

/** The backup's text, or null if the password is wrong or the file was changed. */
export async function openBackup(text: string, password: string): Promise<string | null> {
  try {
    const box = JSON.parse(text) as SealedBackup;
    const key = await derive(password, unb64(box.salt), box.rounds, 'key') as CryptoKey;
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) }, key, unb64(box.data)));
  } catch { return null; }
}

// ---------------- asking for the PIN ----------------
// Any screen can ask (await askPin('backup')); one dialog, drawn by <PinDialog/>, answers.
interface Ask { reason: string; resolve: (ok: boolean) => void }
let asking: Ask | null = null;
const watchers = new Set<() => void>();
const tell = () => watchers.forEach((f) => f());
export function useAsk() {
  return useSyncExternalStore((f) => { watchers.add(f); return () => watchers.delete(f); }, () => asking);
}
export function answer(ok: boolean) {
  const a = asking;
  asking = null;
  tell();
  a?.resolve(ok);
}

let lockFor: () => LockSettings | undefined = () => undefined;
/** The store tells this module where the lock settings are, without importing it (no cycle). */
export function setLockSource(get: () => LockSettings | undefined) { lockFor = get; }

/** Resolves true at once without a PIN; otherwise when the right PIN or fingerprint is given. */
export function askPin(reason: string): Promise<boolean> {
  if (!lockFor()) return Promise.resolve(true);
  if (asking) answer(false);
  return new Promise((resolve) => { asking = { reason, resolve }; tell(); });
}
