import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Connection } from './db';
import { fail } from './http';

function key() {
  const result = Buffer.from(process.env.MFA_KEY || '', 'hex');
  if (result.length !== 32) throw new Error('MFA_KEY must be a 32-byte hex key');
  return result;
}
export function encryptMfa(secret: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  return Buffer.concat([iv, cipher.update(secret), cipher.final(), cipher.getAuthTag()]).toString('hex');
}
export function totp(secret: Buffer, step = Math.floor(Date.now() / 30000)) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac('sha1', secret).update(counter).digest();
  return String((hash.readUInt32BE(hash[hash.length - 1] & 15) & 0x7fffffff) % 1000000).padStart(6,'0');
}
export async function verifyMfa(conn: Connection, id: string, encrypted: string | null, code?: string) {
  if (!code || !encrypted) fail(401,'mfa_required','Kode autentikator diperlukan.');
  const blob = Buffer.from(encrypted,'hex');
  const decipher = createDecipheriv('aes-256-gcm',key(),blob.subarray(0,12));
  decipher.setAuthTag(blob.subarray(-16));
  const secret = Buffer.concat([decipher.update(blob.subarray(12,-16)),decipher.final()]);
  const now = Math.floor(Date.now()/30000);
  const step = [now-1,now,now+1].find(value => timingSafeEqual(Buffer.from(totp(secret,value)),Buffer.from(code)));
  if (step === undefined || !(await conn.query(
    'UPDATE users SET mfa_last_step=$2 WHERE id=$1 AND (mfa_last_step IS NULL OR mfa_last_step<$2)',[id,step])).rowCount)
    fail(401,'mfa_invalid','Kode autentikator tidak berlaku.');
}
