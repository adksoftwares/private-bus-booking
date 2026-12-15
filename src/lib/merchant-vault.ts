import crypto from 'crypto';
import { HttpError } from '@/lib/auth-server';

const VAULT_VERSION = 'v1';

function getVaultKey(): Buffer {
  const rawSecret =
    process.env.MERCHANT_VAULT_SECRET ||
    process.env.GUEST_SESSION_SECRET ||
    '';

  if (!rawSecret || rawSecret.includes('placeholder')) {
    if (process.env.NODE_ENV === 'production') {
      throw new HttpError(500, 'Server security configuration error: MERCHANT_VAULT_SECRET or GUEST_SESSION_SECRET is missing.');
    }
    return crypto.createHash('sha256').update('dev-only-lankabus-merchant-vault-key').digest();
  }

  return Buffer.from(
    crypto.hkdfSync(
      'sha256',
      Buffer.from(rawSecret, 'utf8'),
      Buffer.from('lankabus-salt-v1', 'utf8'),
      Buffer.from('lankabus_merchant_secret_vault_v1', 'utf8'),
      32
    )
  );
}

/**
 * Encrypts a PayHere Client Merchant Secret at rest using AES-256-GCM authenticated encryption.
 */
export function encryptMerchantSecret(plaintext: string): string {
  const secret = plaintext.trim();
  if (!secret) {
    throw new HttpError(400, 'PayHere Merchant Secret cannot be empty.');
  }

  const key = getVaultKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${VAULT_VERSION}:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a stored AES-256-GCM PayHere Client Merchant Secret strictly on the server.
 */
export function decryptMerchantSecret(payload: string): string {
  if (!payload || typeof payload !== 'string') {
    throw new HttpError(500, 'Stored PayHere merchant credentials are invalid.');
  }

  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== VAULT_VERSION) {
    throw new HttpError(500, 'Unsupported encrypted merchant credential format.');
  }

  const [, ivHex, tagHex, cipherHex] = parts;
  if (!/^[a-f0-9]{24}$/i.test(ivHex) || !/^[a-f0-9]{32}$/i.test(tagHex) || !/^[a-f0-9]+$/i.test(cipherHex)) {
    throw new HttpError(500, 'Malformed encrypted merchant credential payload.');
  }

  try {
    const key = getVaultKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(cipherHex, 'hex')),
      decipher.final()
    ]);
    return decrypted.toString('utf8');
  } catch {
    throw new HttpError(500, 'Failed to decrypt PayHere merchant secret.');
  }
}

export function maskBankAccountNumber(accountNumber: string | null | undefined): string {
  const clean = (accountNumber || '').trim();
  if (!clean) return '';
  if (clean.length <= 4) return '••••';
  return `•••• ${clean.slice(-4)}`;
}
