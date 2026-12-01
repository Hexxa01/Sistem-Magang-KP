import { HttpException } from '@nestjs/common';
import { z } from 'zod';
import type { Connection } from './db';

export function fail(status: number, code: string, message: string): never {
  throw new HttpException({ code, message }, status);
}
export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const checked = schema.safeParse(input);
  if (!checked.success) {
    throw new HttpException({code:'invalid_input',message:'Periksa kembali isian.',issues:checked.error.issues.map(i=>({field:i.path.join('.'),message:i.message}))},422);
  }
  return checked.data;
}
export const uuid = (value: unknown) => parse(z.uuid(), value);
export const text = (max: number) => z.string().trim().min(1).max(max);
export const pagination = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
});
export async function audit(db: Connection, actor: string, action: string, id: string, detail = {}) {
  await db.query('INSERT INTO audit_logs(actor,action,resource_id,detail) VALUES($1,$2,$3,$4)',[actor,action,id,detail]);
}
export async function notification(db: Connection, user: string, message: string) {
  await db.query('INSERT INTO notifications(user_id,message) VALUES($1,$2)',[user,message]);
}
