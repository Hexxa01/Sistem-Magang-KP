import { Body, Controller, Get, Post, Patch, Delete, Param, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import { db, transaction, type Connection } from './db';
import { audit, fail, parse, text, uuid } from './http';
import { verifyMfa } from './mfa';

export const opaque = () => randomBytes(32).toString('base64url');
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const email = z.email().max(254).transform(value => value.toLowerCase());
export const password = z.string().min(12).max(128);
export const partnerKind = z.enum(['pokdarwis','umkm','guide']);
const roleSchema = z.enum(['tourist','pokdarwis','umkm','guide','admin']);
const authCode = z.string().regex(/^\d{6}$/);
export type Actor = { id: string; email: string; name: string; role: z.infer<typeof roleSchema>; session_id: string };
const mail = () => nodemailer.createTransport(process.env.SMTP_URL || 'smtp://127.0.0.1:1025');
export async function sendLink(to: string, subject: string, path: string, token: string) {
  const link = new URL(path, (process.env.WEB_ORIGIN || 'http://localhost:3000').split(',')[0].trim());
  link.hash=new URLSearchParams({token}).toString();
  await mail().sendMail({ from:process.env.MAIL_FROM || 'Rancak Trip <no-reply@rancak.local>', to, subject, text: link.toString() });
}
const validRole = `EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id=u.id AND ur.role=s.role)
  AND (s.role IN ('tourist','admin') OR EXISTS (
    SELECT 1 FROM organization_members m JOIN organizations o ON o.id=m.organization_id
    WHERE m.user_id=u.id AND o.kind=s.role AND o.status='approved'))`;
function access(req: Request) {
  const bearer = req.get('authorization');
  return bearer?.startsWith('Bearer ') ? bearer.slice(7) : req.cookies?.rt_access;
}
export async function actor(req: Request, ...roles: Actor['role'][]): Promise<Actor> {
  const token = access(req);
  if (typeof token !== 'string') fail(401,'unauthenticated','Silakan masuk.');
  const result = await db.query<Actor>(`SELECT u.id,u.email,u.name,s.role,s.id session_id FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.access_hash=$1 AND s.access_until>now() AND s.expires_at>now() AND u.verified_at IS NOT NULL
    AND u.suspended_at IS NULL AND ${validRole}`,[digest(token)]);
  const current = result.rows[0];
  if (!current) fail(401,'invalid_session','Sesi kedaluwarsa atau dicabut.');
  if (roles.length && !roles.includes(current.role)) fail(403,'forbidden','Peran ini tidak memiliki akses.');
  return current;
}
async function newSession(conn: Connection, user: string, role: string, id?: string) {
  const accessToken = opaque(), refreshToken = opaque();
  const values = [user,role,digest(accessToken),digest(refreshToken)];
  if (id) await conn.query(`UPDATE sessions SET role=$2,access_hash=$3,refresh_hash=$4,access_until=now()+interval '15 minutes'
     WHERE user_id=$1 AND id=$5`,[...values,id]);
  else await conn.query(`INSERT INTO sessions(user_id,role,access_hash,refresh_hash,access_until,expires_at)
    VALUES($1,$2,$3,$4,now()+interval '15 minutes',now()+interval '30 days')`,values);
  return {accessToken,refreshToken};
}
function deliver(req: Request,res: Response,tokens: Awaited<ReturnType<typeof newSession>>) {
  if (req.get('x-rancak-client') === 'native' && !req.get('origin')) return tokens;
  const options = { httpOnly:true, secure:process.env.NODE_ENV==='production', sameSite:'lax' as const };
  res.cookie('rt_access',tokens.accessToken,{...options,path:'/',maxAge:900000});
  res.cookie('rt_refresh',tokens.refreshToken,{...options,path:'/v3/auth',maxAge:2592000000});
  return { ok:true };
}
function clear(res: Response) {
  res.clearCookie('rt_access',{path:'/'});
  res.clearCookie('rt_refresh',{path:'/v3/auth'});
}
async function issue(conn: Connection, id: string, purpose: 'verify'|'reset') {
  const token = opaque();
  await conn.query(`INSERT INTO account_tokens(hash,user_id,purpose,expires_at)
     VALUES($1,$2,$3,now()+CASE WHEN $3='verify' THEN interval '1 day' ELSE interval '30 minutes' END)`,[digest(token),id,purpose]);
  return token;
}
async function consume(conn:Connection, token:string, purpose:'verify'|'reset') {
  const hash=digest(token);
  const candidate=(await conn.query('SELECT user_id FROM account_tokens WHERE hash=$1 AND purpose=$2 AND expires_at>now()',[hash,purpose])).rows[0];
  if (!candidate) fail(422,'invalid_token','Tautan tidak berlaku.');
  // All outstanding links for this user share the account lock.
  const locked=(await conn.query('SELECT id FROM users WHERE id=$1 AND suspended_at IS NULL FOR UPDATE',[candidate.user_id])).rowCount;
  const consumed=locked && (await conn.query('DELETE FROM account_tokens WHERE hash=$1 AND purpose=$2 AND expires_at>now()',[hash,purpose])).rowCount;
  if (!consumed) fail(422,'invalid_token','Tautan tidak berlaku.');
  await conn.query('DELETE FROM account_tokens WHERE user_id=$1 AND purpose=$2',[candidate.user_id,purpose]);
  return candidate.user_id as string;
}
const tokenValue = z.string().regex(/^[a-zA-Z0-9_-]{43}$/);
const ok = {ok:true};
const fallbackHash = argon2.hash(opaque(),{type:argon2.argon2id});

@Controller('auth')
export class AuthController {
  @Post('register')
  async register(@Body() input: unknown) {
    const value = parse(z.object({email,password,name:text(100),invitation:tokenValue.optional()}), input);
    const hash = await argon2.hash(value.password);
    const token = await transaction(async conn => {
      const user = (await conn.query('INSERT INTO users(email,password_hash,name) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id',[value.email,hash,value.name])).rows[0];
      if (!user) fail(409,'email_exists','Email telah terdaftar.');
      await conn.query("INSERT INTO user_roles VALUES($1,'tourist')",[user.id]);
      if (value.invitation) {
        const invite = (await conn.query(`UPDATE invitations SET consumed_at=now() WHERE hash=$1 AND email=$2
          AND expires_at>now() AND consumed_at IS NULL RETURNING kind`,[digest(value.invitation),value.email])).rows[0];
        if (!invite) fail(422,'invalid_invitation','Undangan tidak berlaku untuk email ini.');
        const org = (await conn.query('INSERT INTO organizations(name,kind) VALUES($1,$2) RETURNING id',[value.name,invite.kind])).rows[0];
        await conn.query('INSERT INTO organization_members VALUES($1,$2)',[org.id,user.id]);
        await conn.query('INSERT INTO verification_requests(organization_id,applicant) VALUES($1,$2)',[org.id,user.id]);
        await audit(conn,user.id,'invitation.accept',org.id);
      }
      return issue(conn,user.id,'verify');
    });
    await sendLink(value.email,'Verifikasi email Rancak Trip','/verifikasi',token);
    return ok;
  }
  @Post('verify')
  async verify(@Body() input: unknown) {
    const {token} = parse(z.object({token:tokenValue}),input);
    await transaction(async conn => {
      const id=await consume(conn,token,'verify');
      await conn.query('UPDATE users SET verified_at=COALESCE(verified_at,now()) WHERE id=$1',[id]);
    });
    return ok;
  }
  @Post('verify/resend')
  async resend(@Body() input: unknown) {
    const value = parse(z.object({email}),input);
    const user = (await db.query('SELECT id FROM users WHERE email=$1 AND verified_at IS NULL AND suspended_at IS NULL',[value.email])).rows[0];
    if (user) await sendLink(value.email,'Verifikasi email Rancak Trip','/verifikasi',await issue(db,user.id,'verify'));
    return ok;
  }
  @Post('login')
  async login(@Body() input: unknown,@Req() req: Request,@Res({passthrough:true}) res: Response) {
    const value = parse(z.object({email,password,role:roleSchema.optional(),code:authCode.optional()}),input);
    const user = (await db.query('SELECT * FROM users WHERE email=$1',[value.email])).rows[0];
    if (!await argon2.verify(user?.password_hash || await fallbackHash,value.password) || !user || user.suspended_at)
      fail(401,'invalid_credentials','Email atau kata sandi tidak sesuai.');
    if (!user.verified_at) fail(403,'verify_email','Verifikasi email untuk masuk.');
    const tokens = await transaction(async conn => {
      const fresh=(await conn.query('SELECT password_hash,mfa_secret FROM users WHERE id=$1 AND suspended_at IS NULL FOR UPDATE',[user.id])).rows[0];
      if (!fresh||fresh.password_hash!==user.password_hash) fail(401,'invalid_credentials','Email atau kata sandi tidak sesuai.');
      const roles = (await conn.query('SELECT role FROM user_roles WHERE user_id=$1',[user.id])).rows.map(row=>row.role);
      const role = value.role ?? (roles.includes('admin') ? 'admin' : 'tourist');
      if (!roles.includes(role)) fail(403,'forbidden','Peran tidak tersedia.');
      if (role === 'admin') await verifyMfa(conn,user.id,fresh.mfa_secret,value.code);
      if (role !== 'admin' && role !== 'tourist' && !(await conn.query(`SELECT 1 FROM organizations o JOIN organization_members m ON m.organization_id=o.id
        WHERE m.user_id=$1 AND o.kind=$2 AND o.status='approved'`,[user.id,role])).rowCount) fail(403,'forbidden','Mitra belum aktif.');
      return newSession(conn,user.id,role);
    });
    return deliver(req,res,tokens);
  }
  @Post('refresh')
  async refresh(@Body() input: unknown,@Req() req: Request,@Res({passthrough:true}) res: Response) {
    const body = parse(z.object({refreshToken:tokenValue.optional()}),input ?? {});
    const token = body.refreshToken ?? req.cookies?.rt_refresh;
    if (!token) fail(401,'unauthenticated','Silakan masuk.');
    const tokens = await transaction(async conn => {
      const session = (await conn.query(`SELECT s.id,s.user_id,s.role FROM sessions s JOIN users u ON u.id=s.user_id
        WHERE s.refresh_hash=$1 AND s.expires_at>now() AND u.suspended_at IS NULL AND u.verified_at IS NOT NULL
        AND ${validRole} FOR UPDATE OF s`,[digest(token)])).rows[0];
      if (!session) fail(401,'invalid_session','Sesi kedaluwarsa atau dicabut.');
      return newSession(conn,session.user_id,session.role,session.id);
    });
    return deliver(req,res,tokens);
  }
  @Post('logout')
  async logout(@Body() input: unknown,@Req() req: Request,@Res({passthrough:true}) res: Response) {
    const {refreshToken} = parse(z.object({refreshToken:tokenValue.optional()}),input ?? {});
    const token = refreshToken || req.cookies?.rt_refresh;
    await db.query('DELETE FROM sessions WHERE access_hash=$1 OR refresh_hash=$2',[digest(access(req) || ''),digest(token || '')]);
    clear(res);
    return ok;
  }
  @Post('reset/request')
  async resetRequest(@Body() input: unknown) {
    const value = parse(z.object({email}),input);
    const user = (await db.query('SELECT id FROM users WHERE email=$1 AND verified_at IS NOT NULL AND suspended_at IS NULL',[value.email])).rows[0];
    if (user) await sendLink(value.email,'Atur ulang kata sandi Rancak Trip','/reset',await issue(db,user.id,'reset'));
    return ok;
  }
  @Post('reset')
  async reset(@Body() input: unknown) {
    const value = parse(z.object({token:tokenValue,password}),input);
    const hash = await argon2.hash(value.password);
    await transaction(async conn => {
      const id=await consume(conn,value.token,'reset');
      await conn.query('UPDATE users SET password_hash=$2 WHERE id=$1',[id,hash]);
      await conn.query('DELETE FROM sessions WHERE user_id=$1',[id]);
      await audit(conn,id,'account.reset',id);
    });
    return ok;
  }
  @Get('me')
  async me(@Req() req: Request) {
    const current = await actor(req);
    const {rows} = await db.query(`SELECT ur.role FROM user_roles ur WHERE ur.user_id=$1 AND
      (ur.role IN ('tourist','admin') OR EXISTS (SELECT 1 FROM organizations o JOIN organization_members m ON m.organization_id=o.id
      WHERE m.user_id=ur.user_id AND o.kind=ur.role AND o.status='approved')) ORDER BY ur.role`,[current.id]);
    return {...current, roles:rows.map(r=>r.role)};
  }
  @Patch('me')
  async profile(@Req() req: Request,@Body() input: unknown) {
    const current = await actor(req);
    const {name} = parse(z.object({name:text(100)}),input);
    await db.query('UPDATE users SET name=$2 WHERE id=$1',[current.id,name]);
    return ok;
  }
  @Post('role')
  async switchRole(@Req() req: Request,@Res({passthrough:true}) res: Response,@Body() input: unknown) {
    const current = await this.me(req);
    const {role,code} = parse(z.object({role:roleSchema,code:authCode.optional()}),input);
    if (!current.roles.includes(role)) fail(403,'forbidden','Peran tidak tersedia.');
    const tokens = await transaction(async conn => {
      if (role === 'admin' && current.role !== 'admin') {
        const user = (await conn.query('SELECT mfa_secret FROM users WHERE id=$1',[current.id])).rows[0];
        await verifyMfa(conn,current.id,user.mfa_secret,code);
      }
      return newSession(conn,current.id,role,current.session_id);
    });
    return deliver(req,res,tokens);
  }
  @Get('mfa')
  async mfa(@Req() req: Request) {
    const current = await actor(req);
    const {rows} = await db.query('SELECT mfa_secret IS NOT NULL enabled FROM users WHERE id=$1',[current.id]);
    return rows[0];
  }
  @Get('sessions')
  async sessions(@Req() req: Request) {
    const current = await actor(req);
    return (await db.query('SELECT id,role,created_at,expires_at,id=$2 current FROM sessions WHERE user_id=$1 AND expires_at>now() ORDER BY created_at DESC',[current.id,current.session_id])).rows;
  }
  @Delete('sessions/:id')
  async revoke(@Req() req: Request,@Param('id') id: string) {
    const current = await actor(req);
    if (!(await db.query('DELETE FROM sessions WHERE id=$1 AND user_id=$2',[uuid(id),current.id])).rowCount)
      fail(404,'not_found','Sesi tidak ditemukan.');
    return ok;
  }
}
