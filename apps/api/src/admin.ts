import { Body,Controller,Delete,Get,Param,Patch,Post,Query,Req } from '@nestjs/common';
import type {Request} from 'express';
import { z } from 'zod';
import { actor,partnerKind } from './auth';
import { masterTables,owned,publicTables,versionDetails } from './catalog';
import { db,transaction } from './db';
import { audit,fail,notification,pagination,parse,text,uuid } from './http';

const ok={ok:true};
const optionalSearch=pagination.extend({q:z.string().trim().max(100).optional()});
const result=(rows:unknown[],p:{limit:number;page:number})=>({items:rows.slice(0,p.limit),page:p.page,limit:p.limit,hasNext:rows.length>p.limit});
const contentStates=z.enum(['draft','pending_review','published','returned','rejected','discarded']);

@Controller('admin')
export class AdminController {
  @Get('content')
  async queue(@Req() req:Request,@Query() input:unknown) {
    await actor(req,'admin');
    const p=parse(optionalSearch.extend({status:contentStates.optional(),archived:z.enum(['true','false']).default('false')}),input);
    const {rows}=await db.query(`SELECT d.id,v.id version_id,v.version,v.name,v.status,v.reason,o.name organization,d.archived_at
      FROM destinations d JOIN organizations o ON o.id=d.organization_id
      JOIN LATERAL (SELECT * FROM content_versions WHERE destination_id=d.id ORDER BY version DESC LIMIT 1) v ON true
      WHERE ($1::text IS NULL OR v.status=$1) AND ($2::text IS NULL OR position(lower($2) in lower(v.name))>0)
      AND (d.archived_at IS NOT NULL)=$3 ORDER BY (v.status='pending_review') DESC,v.updated_at DESC,d.id LIMIT $4 OFFSET $5`,
      [p.status??null,p.q??null,p.archived==='true',p.limit+1,(p.page-1)*p.limit]);
    return result(rows,p);
  }
  @Get('content/:id')
  async review(@Req() req:Request,@Param('id') id:string) {
    const user=await actor(req,'admin');
    const d=await owned(db,user.id,id,false,true);
    const {rows}=await db.query('SELECT id,version,status,reason,updated_at FROM content_versions WHERE destination_id=$1 ORDER BY version DESC',[id]);
    return {destination:d,history:rows,latest:await versionDetails(db,rows[0].id),published:d.published_version_id?await versionDetails(db,d.published_version_id):null};
  }
  @Post('content/:id/decision')
  async decide(@Req() req:Request,@Param('id') id:string,@Body() input:unknown) {
    const user=await actor(req,'admin');
    const v=parse(z.object({version_id:z.uuid(),status:z.enum(['published','returned','rejected']),reason:text(1000).optional(),
      media:z.array(z.object({id:z.uuid(),approve:z.boolean()})).max(12).default([])})
      .refine(v=>v.status==='published'||!!v.reason,{path:['reason'],message:'Alasan wajib.'}),input);
    return transaction(async c=>{
      const d=await owned(c,user.id,id,true,true);
      const row=(await c.query("SELECT * FROM content_versions WHERE destination_id=$1 AND id=$2 AND status='pending_review' FOR UPDATE",[id,v.version_id])).rows[0];
      if (!row||d.archived_at) fail(409,'stale_review','Revisi sudah diputuskan atau diarsipkan.');
      if (v.status==='published') {
        const pending=(await c.query("SELECT id FROM destination_media WHERE version_id=$1 AND state='pending_review' ORDER BY id FOR UPDATE",[row.id])).rows;
        const decisions=new Map(v.media.map(m=>[m.id,m.approve]));
        if (decisions.size!==v.media.length||decisions.size!==pending.length||pending.some(m=>!decisions.has(m.id)))
          fail(422,'media_decisions','Tentukan keputusan untuk setiap media baru.');
        for (const m of pending) {
          await c.query('UPDATE destination_media SET state=$2,cover=cover AND $3 WHERE id=$1',[m.id,decisions.get(m.id)?'approved':'rejected',decisions.get(m.id)]);
          await audit(c,user.id,decisions.get(m.id)?'media.approve':'media.reject',m.id);
        }
        await c.query(`UPDATE destinations SET published_version_id=$2,coordinates=CASE WHEN $3::double precision IS NULL
          THEN NULL ELSE ST_SetSRID(ST_MakePoint($3,$4),4326)::geography END WHERE id=$1`,[id,row.id,row.longitude,row.latitude]);
      }
      await c.query('UPDATE content_versions SET status=$2,reason=$3,reviewer=$4,updated_at=now() WHERE id=$1',[row.id,v.status,v.reason??null,user.id]);
      const members=(await c.query('SELECT user_id FROM organization_members WHERE organization_id=$1',[d.organization_id])).rows;
      const labels={published:'diterbitkan',returned:'dikembalikan',rejected:'ditolak'};
      for (const member of members) await notification(c,member.user_id,`${row.name} versi ${row.version} ${labels[v.status]}.${v.reason?' '+v.reason:''}`);
      await audit(c,user.id,'content.'+v.status,id,{version:row.id});
      return ok;
    });
  }
  @Post('content/:id/archive')
  async archive(@Req() req:Request,@Param('id') id:string,@Body() input:unknown) {
    const user=await actor(req,'admin');
    const {reason}=parse(z.object({reason:text(1000)}),input);
    return transaction(async c=>{
      const row=await owned(c,user.id,id,true,true);
      if (row.archived_at) fail(409,'archived','Destinasi sudah diarsipkan.');
      await c.query('UPDATE destinations SET archived_at=now() WHERE id=$1',[id]);
      await audit(c,user.id,'content.archive',id,{reason});
      return ok;
    });
  }
  @Get('users')
  async users(@Req() req:Request,@Query() input:unknown) {
    await actor(req,'admin');
    const p=parse(optionalSearch,input);
    const {rows}=await db.query(`SELECT id,email,name,verified_at,suspended_at,created_at,
      ARRAY(SELECT role FROM user_roles WHERE user_id=u.id ORDER BY role) roles
      FROM users u WHERE ($1::text IS NULL OR position(lower($1) in lower(name || ' ' || email))>0)
      ORDER BY created_at DESC,id LIMIT $2 OFFSET $3`,[p.q??null,p.limit+1,(p.page-1)*p.limit]);
    return result(rows,p);
  }
  @Patch('users/:id')
  async user(@Req() req:Request,@Param('id') id:string,@Body() input:unknown) {
    const admin=await actor(req,'admin');
    const v=parse(z.object({suspended:z.boolean().optional(),role:partnerKind.optional(),enabled:z.boolean().optional(),reason:text(500)})
      .refine(v=>v.suspended!==undefined||!!v.role).refine(v=>!v.role||v.enabled!==undefined),input);
    if (id===admin.id) fail(422,'self_admin','Akun sendiri tidak dapat diubah di halaman ini.');
    return transaction(async c=>{
      const row=(await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[uuid(id)])).rows[0];
      if (!row) fail(404,'not_found','Akun tidak ditemukan.');
      if ((await c.query("SELECT 1 FROM user_roles WHERE user_id=$1 AND role='admin'",[id])).rowCount)
        fail(403,'protected_admin','Akun Super Admin dikelola lewat prosedur operasional.');
      if (v.suspended!==undefined) {
        await c.query('UPDATE users SET suspended_at=CASE WHEN $2 THEN now() ELSE NULL END WHERE id=$1',[id,v.suspended]);
        if (v.suspended) await c.query('DELETE FROM sessions WHERE user_id=$1',[id]);
      }
      if (v.role && v.enabled) {
        if (!(await c.query(`SELECT 1 FROM organizations o JOIN organization_members m ON m.organization_id=o.id
          WHERE m.user_id=$1 AND o.kind=$2 AND o.status='approved'`,[id,v.role])).rowCount)
          fail(409,'verification_required','Peran membutuhkan organisasi yang disetujui.');
        await c.query('INSERT INTO user_roles VALUES($1,$2) ON CONFLICT DO NOTHING',[id,v.role]);
      }
      if (v.role && !v.enabled) {
        await c.query('DELETE FROM user_roles WHERE user_id=$1 AND role=$2',[id,v.role]);
        await c.query('DELETE FROM sessions WHERE user_id=$1 AND role=$2',[id,v.role]);
      }
      await audit(c,admin.id,'user.change',id,v);
      return ok;
    });
  }
  @Get('organizations')
  async orgs(@Req() req:Request,@Query() input:unknown) {
    await actor(req,'admin');
    const p=parse(optionalSearch,input);
    const {rows}=await db.query(`SELECT o.*,v.id verification_id,(SELECT count(*)::int FROM destinations WHERE organization_id=o.id) destinations
      FROM organizations o JOIN verification_requests v ON v.organization_id=o.id
      WHERE ($1::text IS NULL OR position(lower($1) in lower(o.name))>0)
      ORDER BY o.name,o.id LIMIT $2 OFFSET $3`,[p.q??null,p.limit+1,(p.page-1)*p.limit]);
    return result(rows,p);
  }
  @Get('master/:resource')
  async master(@Req() req:Request,@Param('resource') type:string) {
    await actor(req,'admin');
    return (await db.query(`SELECT * FROM ${masterTables[parse(publicTables,type)]} ORDER BY id`)).rows;
  }
  @Post('master/:resource')
  createMaster(@Req() req:Request,@Param('resource') type:string,@Body() input:unknown) {
    return this.writeMaster(req,type,input);
  }
  @Patch('master/:resource/:id')
  editMaster(@Req() req:Request,@Param('resource') type:string,@Param('id') id:string,@Body() input:unknown) {
    return this.writeMaster(req,type,input,uuid(id));
  }
  private async writeMaster(req:Request,type:string,input:unknown,id?:string) {
    const user=await actor(req,'admin');
    const table=masterTables[parse(publicTables,type)];
    const data=table==='regions' ? parse(z.object({name:text(120),parent_id:z.uuid().nullable().default(null)}),input)
      : table==='faq'?parse(z.object({question:text(250),answer:text(4000),visible:z.boolean().default(true)}),input)
      : table==='banners'?parse(z.object({title:text(120),body:text(500),visible:z.boolean().default(true)}),input)
      : parse(z.object({name:text(120)}),input);
    const cols=Object.keys(data);
    const values=Object.values(data);
    return transaction(async c=>{
      if (table==='regions') {
        await c.query('LOCK TABLE regions IN SHARE ROW EXCLUSIVE MODE');
        const parent='parent_id' in data?data.parent_id:null;
        if (id&&parent&&(await c.query(`WITH RECURSIVE ancestors AS (SELECT id,parent_id FROM regions WHERE id=$1
          UNION SELECT r.id,r.parent_id FROM regions r JOIN ancestors a ON a.parent_id=r.id) SELECT 1 FROM ancestors WHERE id=$2`,[parent,id])).rowCount)
          fail(422,'region_cycle','Wilayah induk membuat hierarki melingkar.');
      }
      const row=id ? (await c.query(`UPDATE ${table} SET ${cols.map((key,i)=>key+'=$'+(i+1)).join(',')}
        WHERE id=$${cols.length+1} RETURNING *`,[...values,id])).rows[0] :
        (await c.query(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map((_,i)=>'$'+(i+1)).join(',')}) RETURNING *`,values)).rows[0];
      if (!row) fail(404,'not_found','Data tidak ditemukan.');
      await audit(c,user.id,id?'master.update':'master.create',row.id,{table});
      return row;
    });
  }
  @Delete('master/:resource/:id')
  async deleteMaster(@Req() req:Request,@Param('resource') type:string,@Param('id') id:string) {
    const user=await actor(req,'admin');
    const table=masterTables[parse(publicTables,type)];
    return transaction(async c=>{
      if (!(await c.query(`DELETE FROM ${table} WHERE id=$1`,[uuid(id)])).rowCount)
        fail(404,'not_found','Data tidak ditemukan.');
      await audit(c,user.id,'master.delete',id,{table});
      return ok;
    });
  }
  @Get('reports')
  async reports(@Req() req:Request,@Query() input:unknown) {
    await actor(req,'admin');
    const p=parse(pagination.extend({status:z.enum(['open','resolved','dismissed']).optional()}),input);
    const {rows}=await db.query(`SELECT r.*,v.name destination FROM reports r JOIN destinations d ON d.id=r.destination_id
      LEFT JOIN content_versions v ON v.id=d.published_version_id WHERE ($1::text IS NULL OR r.status=$1)
      ORDER BY (r.status='open') DESC,r.created_at DESC,r.id LIMIT $2 OFFSET $3`,[p.status??null,p.limit+1,(p.page-1)*p.limit]);
    return result(rows,p);
  }
  @Patch('reports/:id')
  async resolve(@Req() req:Request,@Param('id') id:string,@Body() input:unknown) {
    const user=await actor(req,'admin');
    const v=parse(z.object({status:z.enum(['resolved','dismissed']),resolution:text(1000)}),input);
    return transaction(async c=>{
      if (!(await c.query("UPDATE reports SET status=$2,resolution=$3 WHERE id=$1 AND status='open'",[uuid(id),v.status,v.resolution])).rowCount)
        fail(409,'not_open','Laporan tidak terbuka.');
      await audit(c,user.id,'report.'+v.status,id);
      return ok;
    });
  }
  @Get('audit')
  async ledger(@Req() req:Request,@Query() input:unknown) {
    await actor(req,'admin');
    const p=parse(optionalSearch,input);
    const {rows}=await db.query(`SELECT * FROM audit_logs WHERE ($1::text IS NULL OR position(lower($1) in lower(action))>0)
      ORDER BY id DESC LIMIT $2 OFFSET $3`,[p.q??null,p.limit+1,(p.page-1)*p.limit]);
    return result(rows,p);
  }
}

@Controller()
export class ActivityController {
  @Get('notifications')
  async notifications(@Req() req:Request,@Query() input:unknown) {
    const user=await actor(req);
    const p=parse(pagination,input);
    const {rows}=await db.query('SELECT id,message,read_at,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC,id LIMIT $2 OFFSET $3',
      [user.id,p.limit+1,(p.page-1)*p.limit]);
    const unread=(await db.query('SELECT count(*)::int n FROM notifications WHERE user_id=$1 AND read_at IS NULL',[user.id])).rows[0].n;
    return {...result(rows,p),unread};
  }
  @Patch('notifications/:id')
  async read(@Req() req:Request,@Param('id') id:string) {
    const user=await actor(req);
    if (!(await db.query('UPDATE notifications SET read_at=COALESCE(read_at,now()) WHERE id=$1 AND user_id=$2',[uuid(id),user.id])).rowCount)
      fail(404,'not_found','Notifikasi tidak ditemukan.');
    return ok;
  }
  @Get('analytics/summary')
  async summary(@Req() req:Request,@Query() input:unknown) {
    const user=await actor(req,'admin','pokdarwis','umkm','guide');
    const {organization}=parse(z.object({organization:z.uuid().optional()}),input);
    const admin=user.role==='admin';
    if (organization) {
      const r=await db.query(`SELECT id FROM organizations o WHERE id=$1 AND ($3::boolean OR
        (o.status='approved' AND o.kind=$4 AND EXISTS(SELECT 1 FROM organization_members WHERE organization_id=o.id AND user_id=$2)))`,[organization,user.id,admin,user.role]);
      if (!r.rowCount) fail(404,'not_found','Organisasi tidak ditemukan.');
    }
    const {rows}=await db.query(`WITH org AS (SELECT o.id FROM organizations o
      WHERE ($1::uuid IS NULL OR o.id=$1) AND ($3::boolean OR (o.status='approved' AND o.kind=$4 AND EXISTS(
      SELECT 1 FROM organization_members WHERE organization_id=o.id AND user_id=$2)))),
      dest AS (SELECT d.* FROM destinations d JOIN org ON org.id=d.organization_id)
      SELECT (SELECT count(*)::int FROM organizations o JOIN org ON org.id=o.id WHERE o.status='approved') partners,
        CASE WHEN $3 AND $1 IS NULL THEN (SELECT count(*)::int FROM users)
        ELSE (SELECT count(DISTINCT m.user_id)::int FROM organization_members m JOIN org ON org.id=m.organization_id) END users,
        (SELECT count(*)::int FROM dest) destinations,
        (SELECT count(*)::int FROM dest WHERE published_version_id IS NOT NULL AND archived_at IS NULL) published,
        count(*) FILTER(WHERE e.kind='view')::int views,count(*) FILTER(WHERE e.kind IN ('phone','whatsapp'))::int contact_clicks
        FROM analytics_events e JOIN dest ON dest.id=e.destination_id`,[organization??null,user.id,admin,user.role]);
    return rows[0];
  }
}
