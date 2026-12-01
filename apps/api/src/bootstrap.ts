import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import { db, transaction } from './db';
import { email, password } from './auth';
import { encryptMfa } from './mfa';
import { audit, parse } from './http';

function base32(bytes: Buffer) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = Array.from(bytes,byte=>byte.toString(2).padStart(8,'0')).join('');
  return (bits.match(/.{1,5}/g) || []).map(chunk=>alphabet[parseInt(chunk.padEnd(5,'0'),2)]).join('');
}
async function main() {
  const address = parse(email,process.env.ADMIN_EMAIL);
  if (process.stdin.isTTY) throw new Error('Salurkan kata sandi dari input standar yang aman.');
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const hash = await argon2.hash(parse(password,Buffer.concat(chunks).toString().replace(/\r?\n$/,'')));
  const secret = randomBytes(20);
  await transaction(async conn => {
    const current = (await conn.query("INSERT INTO users(email,password_hash,name,verified_at,mfa_secret) VALUES($1,$2,'Super Admin',now(),$3) RETURNING id",
      [address,hash,encryptMfa(secret)])).rows[0];
    await conn.query("INSERT INTO user_roles VALUES($1,'admin')",[current.id]);
    await audit(conn,current.id,'admin.bootstrap',current.id);
  });
  console.log('Simpan kunci satu kali ini di aplikasi autentikator: '+base32(secret));
}
main().catch(() => { console.error('Bootstrap gagal. Periksa ADMIN_EMAIL unik, MFA_KEY, input kata sandi, dan database.'); process.exitCode=1; }).finally(()=>db.end());
