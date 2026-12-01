import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { actor } from './auth';
import { db, transaction, type Connection } from './db';
import { audit, fail, pagination, parse, text, uuid } from './http';

const emptyToUndefined = (value:unknown) => value === '' ? undefined : value;
const optionalPrice = z.preprocess(emptyToUndefined,z.coerce.number().int().min(0).max(2147483647).optional());
const optionalUuid = z.preprocess(emptyToUndefined,z.uuid().optional());
const filters = pagination.extend({
  q:z.string().trim().max(100).optional(), region:optionalUuid, category:optionalUuid,
  facility:optionalUuid, maxPrice:optionalPrice, sort:z.preprocess(emptyToUndefined,z.enum(['name','price','recent']).default('name'))
});
const sorts = {name:'v.name,d.id',price:'v.price NULLS LAST,v.name,d.id',recent:'v.updated_at DESC,d.id'};
const publicFrom = `FROM destinations d JOIN content_versions v ON v.id=d.published_version_id AND v.status='published'
 JOIN regions r ON r.id=v.region_id JOIN categories c ON c.id=v.category_id`;
const visible = 'd.archived_at IS NULL';
const summary = `d.id,v.slug,v.name,v.demo,v.price,v.latitude,v.longitude,
  r.name region,c.name category,CASE WHEN NOT v.demo THEN d.operational_status END operational_status,
  CASE WHEN NOT v.demo THEN d.status_updated_at END status_updated_at,
  (SELECT jsonb_build_object('id',m.id,'alt',m.alt,'mime',m.mime) FROM destination_media m
   WHERE m.version_id=v.id AND m.state='approved' ORDER BY m.cover DESC,m.created_at,m.id LIMIT 1) cover`;
const ok = {ok:true};

export const masterTables = {regions:'regions',categories:'categories',facilities:'facilities',faq:'faq',banners:'banners'} as const;
export const publicTables = z.enum(['regions','categories','facilities','faq','banners']);

@Controller('favorites')
export class FavoritesController {
  @Get()
  async list(@Req() req:Request,@Query() input:unknown) {
    const user = await actor(req,'tourist');
    const {page,limit} = parse(pagination,input);
    const {rows} = await db.query(`SELECT ${summary} ${publicFrom}
      JOIN favorites f ON f.destination_id=d.id WHERE f.user_id=$1 AND ${visible}
      ORDER BY f.created_at DESC,d.id LIMIT $2 OFFSET $3`,[user.id,limit+1,(page-1)*limit]);
    return {items:rows.slice(0,limit),page,limit,hasNext:rows.length>limit};
  }

  @Post(':id')
  async save(@Req() req:Request,@Param('id') id:string) {
    const user = await actor(req,'tourist');
    const result = await db.query(`WITH available AS (
      SELECT d.id ${publicFrom} WHERE d.id=$2 AND ${visible}
    ), saved AS (
      INSERT INTO favorites(user_id,destination_id) SELECT $1,id FROM available
      ON CONFLICT DO NOTHING
    ) SELECT id FROM available`,[user.id,uuid(id)]);
    if (!result.rowCount) fail(404,'not_found','Destinasi tidak ditemukan.');
    return ok;
  }

  @Delete(':id')
  async remove(@Req() req:Request,@Param('id') id:string) {
    const user = await actor(req,'tourist');
    await db.query('DELETE FROM favorites WHERE user_id=$1 AND destination_id=$2',[user.id,uuid(id)]);
    return ok;
  }
}

@Controller('public')
export class CatalogController {
  @Get('master/:resource')
  async master(@Param('resource') type:string) {
    const resource = parse(publicTables,type);
    const editorial = resource==='faq'||resource==='banners';
    return (await db.query(`SELECT * FROM ${masterTables[resource]} ${editorial?'WHERE visible':''} ORDER BY ${editorial?'id':'name,id'}`)).rows;
  }
  @Get('destinations')
  async list(@Query() input: unknown) {
    return this.listPublished(input,false);
  }
  @Get('recommendations')
  async recommendations(@Query() input: unknown) {
    return this.listPublished(input,true);
  }
  private async listPublished(input:unknown,recommendations:boolean) {
    const f = parse(filters,input);
    const values = [f.q ?? null, f.region ?? null,f.category ?? null,f.facility ?? null,f.maxPrice ?? null,f.limit+1,(f.page-1)*f.limit,recommendations];
    const {rows} = await db.query(`WITH RECURSIVE scope AS (SELECT id FROM regions WHERE id=$2 UNION SELECT r0.id FROM regions r0 JOIN scope s ON r0.parent_id=s.id) SELECT ${summary} ${publicFrom} WHERE ${visible}
      AND ($1::text IS NULL OR position(lower($1) in lower(v.name || ' ' || r.name || ' ' || v.description))>0)
      AND ($2::uuid IS NULL OR v.region_id IN (SELECT id FROM scope))
      AND (NOT $8::boolean OR d.operational_status='open')
      AND ($3::uuid IS NULL OR v.category_id=$3)
      AND ($4::uuid IS NULL OR EXISTS(SELECT 1 FROM destination_facilities f WHERE f.version_id=v.id AND f.facility_id=$4))
      AND ($5::integer IS NULL OR v.price<=$5) ORDER BY CASE WHEN $8::boolean AND $1::text IS NOT NULL AND lower(v.name)=lower($1) THEN 0 ELSE 1 END,
      ${sorts[f.sort]} LIMIT $6 OFFSET $7`,values);
    const items=rows.slice(0,f.limit).map(row=>recommendations?{...row,recommendation_reason:
      f.facility?'Sesuai fasilitas yang dipilih':f.maxPrice!==undefined?'Dalam anggaran yang dipilih':
      f.q?'Sesuai kata kunci pencarian':f.region||f.category?`Sesuai pilihan: ${row.category} di ${row.region}`:
      row.demo?'Destinasi contoh katalog':`${row.category} di ${row.region} · status buka`}:row);
    return {items,page:f.page,limit:f.limit,hasNext:rows.length>f.limit};
  }
  @Get('map')
  async map(@Query() input: unknown) {
    const result = await this.list(input);
    return {...result,pins:result.items.filter(row=>row.latitude!==null)};
  }
  @Get('destinations/:id')
  async detail(@Param('id') id:string) {
    const {rows} = await db.query(`SELECT ${summary},v.description,v.address,v.phone,v.whatsapp,v.maps_url,
      CASE WHEN NOT v.demo THEN d.operational_reason END operational_reason,
      CASE WHEN NOT v.demo THEN d.expected_open_at END expected_open_at,
      ARRAY(SELECT f.name FROM destination_facilities df JOIN facilities f ON f.id=df.facility_id WHERE df.version_id=v.id ORDER BY f.name) facilities,
      COALESCE((SELECT jsonb_agg(h ORDER BY h.day) FROM (SELECT day,opens,closes FROM opening_hours WHERE version_id=v.id) h),'[]') hours,
      COALESCE((SELECT jsonb_agg(m ORDER BY m.cover DESC,m.id) FROM
        (SELECT id,alt,mime,cover,captions_key IS NOT NULL has_captions FROM destination_media WHERE version_id=v.id AND state='approved') m),'[]') media
      ${publicFrom} WHERE ${visible} AND d.id=$1`,[uuid(id)]);
    if (!rows[0]) fail(404,'not_found','Destinasi tidak ditemukan.');
    return rows[0];
  }
  @Post('destinations/:id/events')
  async event(@Param('id') id:string,@Body() input: unknown) {
    const {kind} = parse(z.object({kind:z.enum(['view','phone','whatsapp'])}),input);
    const result = await db.query(`INSERT INTO analytics_events(destination_id,kind) SELECT d.id,$2 ${publicFrom}
      WHERE d.id=$1 AND ${visible} AND ($2='view' OR ($2='phone' AND v.phone IS NOT NULL) OR ($2='whatsapp' AND v.whatsapp IS NOT NULL))`,[uuid(id),kind]);
    if (!result.rowCount) fail(404,'not_found','Destinasi atau kontak tidak ditemukan.');
    return ok;
  }
  @Post('destinations/:id/reports')
  async report(@Req() req: Request,@Param('id') id:string,@Body() input:unknown) {
    const {message} = parse(z.object({message:text(1500)}),input);
    const current = req.get('authorization') || req.cookies?.rt_access ? await actor(req) : null;
    if (!(await db.query(`INSERT INTO reports(user_id,destination_id,message) SELECT $2,d.id,$3 ${publicFrom}
      WHERE d.id=$1 AND ${visible}`,[uuid(id),current?.id ?? null,message])).rowCount) fail(404,'not_found','Destinasi tidak ditemukan.');
    return ok;
  }
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export function validMapUrl(value:string) {
  try {
    const u = new URL(value);
    return u.protocol==='https:' && !u.port && !u.username && !u.password
      && ['www.google.com','maps.google.com'].includes(u.hostname)
      && /^\/maps\/(search|place|dir|@|data)(\/|$)/.test(u.pathname)
      && !['url','redirect','continue','next','link'].some(key=>u.searchParams.has(key));
  } catch { return false; }
}
const tel = z.string().regex(/^\+[1-9]\d{7,14}$/);
const content = z.object({
  expected_edit_revision:z.number().int().min(0).optional(),
  name:text(120),description:text(10000),address:text(300),region_id:z.uuid(),category_id:z.uuid(),
  price:z.number().int().min(0).max(2147483647).nullable().default(null),
  latitude:z.number().min(-90).max(90).nullable().default(null), longitude:z.number().min(-180).max(180).nullable().default(null),
  maps_url:z.string().max(500).refine(validMapUrl).nullable().default(null),
  phone:tel.nullable().default(null),whatsapp:tel.nullable().default(null),
  facilities:z.array(z.uuid()).max(30).default([]),
  hours:z.array(z.object({day:z.number().int().min(1).max(7),opens:time,closes:time}).refine(h=>h.closes>h.opens)).max(7).default([])
}).refine(v=>(v.latitude===null)===(v.longitude===null),{path:['latitude'],message:'Koordinat harus berpasangan.'})
  .refine(v=>new Set(v.hours.map(h=>h.day)).size===v.hours.length,{path:['hours'],message:'Hari tidak boleh ganda.'})
  .refine(v=>v.facilities.length===new Set(v.facilities).size,{path:['facilities'],message:'Fasilitas tidak boleh ganda.'});

export async function owned(conn:Connection, user:string, id:string, lock=false, admin=false) {
  const {rows} = await conn.query(`SELECT d.* FROM destinations d JOIN organizations o ON o.id=d.organization_id
    WHERE d.id=$1 AND ($3::boolean OR (o.status='approved' AND o.kind='pokdarwis' AND EXISTS (
      SELECT 1 FROM organization_members m WHERE m.organization_id=o.id AND m.user_id=$2))) ${lock?'FOR UPDATE OF d':''}`,[uuid(id),user,admin]);
  if (!rows[0]) fail(404,'not_found','Destinasi tidak ditemukan.');
  return rows[0];
}
export async function versionDetails(conn:Connection,id:string) {
  return (await conn.query(`SELECT v.*, ARRAY(SELECT facility_id FROM destination_facilities WHERE version_id=v.id ORDER BY facility_id) facilities,
    COALESCE((SELECT jsonb_agg(h ORDER BY h.day) FROM (SELECT day,to_char(opens,'HH24:MI') opens,to_char(closes,'HH24:MI') closes FROM opening_hours WHERE version_id=v.id) h),'[]') hours,
    COALESCE((SELECT jsonb_agg(m ORDER BY m.cover DESC,m.id) FROM
      (SELECT id,state,alt,mime,cover,failure,captions_key IS NOT NULL has_captions FROM destination_media WHERE version_id=v.id) m),'[]') media
    FROM content_versions v WHERE v.id=$1`,[id])).rows[0];
}
async function writeContent(conn:Connection,id:string,user:string,input:unknown) {
  const v = parse(content,input);
  const slug = v.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'destinasi';
  const data = [id,user,v.name,slug,v.description,v.address,v.region_id,v.category_id,v.price,v.longitude,v.latitude,v.maps_url,v.phone,v.whatsapp];
  const draft = (await conn.query(`SELECT id,status,edit_revision FROM content_versions WHERE destination_id=$1 AND status IN ('draft','pending_review') FOR UPDATE`,[id])).rows[0];
  if (draft?.status==='pending_review') fail(409,'review_in_progress','Revisi sedang ditinjau.');
  if (draft && v.expected_edit_revision!==draft.edit_revision && (draft.edit_revision>0 || v.expected_edit_revision!==undefined))
    fail(409,'stale_draft','Draf telah diperbarui. Muat ulang sebelum menyimpan.');
  const row = draft ? (await conn.query(`UPDATE content_versions SET author=$2,name=$3,slug=$4,description=$5,address=$6,
    region_id=$7,category_id=$8,price=$9,longitude=$10,latitude=$11,maps_url=$12,phone=$13,whatsapp=$14,updated_at=now(),edit_revision=edit_revision+1
    WHERE destination_id=$1 AND status='draft' RETURNING id`,data)).rows[0] :
    (await conn.query(`INSERT INTO content_versions(destination_id,author,name,slug,description,address,region_id,category_id,price,
      longitude,latitude,maps_url,phone,whatsapp,version,demo)
      SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,
      COALESCE((SELECT max(version) FROM content_versions WHERE destination_id=$1),0)+1,
      COALESCE((SELECT demo FROM content_versions WHERE destination_id=$1 ORDER BY version DESC LIMIT 1),false) RETURNING id`,data)).rows[0];
  if (!draft) await conn.query(`INSERT INTO destination_media(version_id,state,source_key,object_key,thumbnail_key,captions_key,mime,alt,cover)
    SELECT $2,state,source_key,object_key,thumbnail_key,captions_key,mime,alt,cover FROM destination_media
    WHERE version_id=(SELECT id FROM content_versions WHERE destination_id=$1 AND id<>$2 AND status<>'discarded' ORDER BY version DESC LIMIT 1)
    AND state IN ('approved','pending_review')`,[id,row.id]);
  await conn.query('DELETE FROM destination_facilities WHERE version_id=$1',[row.id]);
  await conn.query('DELETE FROM opening_hours WHERE version_id=$1',[row.id]);
  for (const facility of v.facilities) await conn.query('INSERT INTO destination_facilities VALUES($1,$2)',[row.id,facility]);
  for (const h of v.hours) await conn.query('INSERT INTO opening_hours VALUES($1,$2,$3,$4)',[row.id,h.day,h.opens,h.closes]);
  await audit(conn,user,'destination.draft',id,{version:row.id});
  return {id,version_id:row.id};
}

@Controller()
export class DestinationController {
  @Get('partner/destinations')
  async list(@Req() req: Request,@Query() input:unknown) {
    const user = await actor(req,'pokdarwis');
    const p = parse(pagination,input);
    const {rows} = await db.query(`SELECT d.id,d.organization_id,d.published_version_id,d.archived_at,d.operational_status,
      v.name,v.status,v.reason FROM destinations d JOIN organizations o ON o.id=d.organization_id
      JOIN organization_members m ON m.organization_id=o.id
      JOIN LATERAL (SELECT name,status,reason FROM content_versions WHERE destination_id=d.id ORDER BY version DESC LIMIT 1) v ON true
      WHERE m.user_id=$1 AND o.status='approved' AND o.kind='pokdarwis' ORDER BY v.name,d.id LIMIT $2 OFFSET $3`,[user.id,p.limit+1,(p.page-1)*p.limit]);
    return {...p,items:rows.slice(0,p.limit),hasNext:rows.length>p.limit};
  }
  @Post('partner/destinations')
  async create(@Req() req: Request,@Body() input:unknown) {
    const user = await actor(req,'pokdarwis');
    const {organization_id} = parse(z.object({organization_id:z.uuid()}),input);
    return transaction(async c=>{
      const org = (await c.query(`SELECT o.id FROM organizations o JOIN organization_members m ON m.organization_id=o.id
        WHERE o.id=$1 AND m.user_id=$2 AND o.kind='pokdarwis' AND o.status='approved' FOR SHARE OF o`,[organization_id,user.id])).rows[0];
      if (!org) fail(404,'not_found','Organisasi tidak ditemukan.');
      const {id} = (await c.query('INSERT INTO destinations(organization_id) VALUES($1) RETURNING id',[org.id])).rows[0];
      return writeContent(c,id,user.id,input);
    });
  }
  @Get('partner/destinations/:id')
  async detail(@Req() req:Request,@Param('id') id:string) {
    const user = await actor(req,'pokdarwis','admin');
    const destination = await owned(db,user.id,id,false,user.role==='admin');
    const {rows} = await db.query('SELECT id,version,status,reason,updated_at FROM content_versions WHERE destination_id=$1 ORDER BY version DESC',[id]);
    return {destination,history:rows,latest:rows[0] ? await versionDetails(db,rows[0].id):null,
      published:destination.published_version_id ? await versionDetails(db,destination.published_version_id):null};
  }
  @Patch('partner/destinations/:id')
  async edit(@Req() req:Request,@Param('id') id:string,@Body() input:unknown) {
    const user = await actor(req,'pokdarwis','admin');
    return transaction(async c=>{
      const row = await owned(c,user.id,id,true,user.role==='admin');
      if (row.archived_at) fail(409,'archived','Destinasi diarsipkan.');
      return writeContent(c,id,user.id,input);
    });
  }
  @Delete('partner/destinations/:id/draft')
  async discard(@Req() req: Request,@Param('id') id:string) {
    const user = await actor(req,'pokdarwis','admin');
    return transaction(async c=>{
      const row = await owned(c,user.id,id,true,user.role==='admin');
      if (row.archived_at) fail(409,'archived','Destinasi diarsipkan.');
      const result=await c.query("UPDATE content_versions SET status='discarded',updated_at=now() WHERE destination_id=$1 AND status='draft' RETURNING id",[id]);
      if (!result.rowCount) fail(409,'no_draft','Tidak ada draf aktif.');
      await audit(c,user.id,'destination.discard',id,{version:result.rows[0].id});
      return ok;
    });
  }
  @Get('partner/destinations/:id/versions/:version')
  async history(@Req() req:Request,@Param('id') id:string,@Param('version') version:string) {
    const user=await actor(req,'pokdarwis','admin');
    await owned(db,user.id,id,false,user.role==='admin');
    const {rows}=await db.query('SELECT id FROM content_versions WHERE destination_id=$1 AND id=$2',[id,uuid(version)]);
    if(!rows.length) fail(404,'not_found','Versi tidak ditemukan.');
    return versionDetails(db,rows[0].id);
  }
  @Post('partner/destinations/:id/submit')
  async submit(@Req() req:Request,@Param('id') id:string) {
    const user = await actor(req,'pokdarwis','admin');
    return transaction(async c=>{
      const row = await owned(c,user.id,id,true,user.role==='admin');
      if (row.archived_at) fail(409,'archived','Destinasi diarsipkan.');
      const draft = (await c.query("SELECT id FROM content_versions WHERE destination_id=$1 AND status='draft' FOR UPDATE",[id])).rows[0];
      if (!draft) fail(409,'no_draft','Tidak ada draf aktif.');
      if ((await c.query("SELECT 1 FROM destination_media WHERE version_id=$1 AND state IN ('processing','failed')",[draft.id])).rowCount)
        fail(409,'media_unready','Hapus media gagal dan tunggu pemrosesan selesai.');
      await c.query("UPDATE content_versions SET status='pending_review',updated_at=now() WHERE id=$1",[draft.id]);
      await audit(c,user.id,'destination.submit',id,{version:draft.id});
      return ok;
    });
  }
  @Patch('partner/destinations/:id/status')
  async status(@Req() req:Request,@Param('id') id:string,@Body() input:unknown) {
    const user = await actor(req,'pokdarwis','admin');
    const change = parse(z.object({
      status:z.enum(['open','closed','maintenance']),reason:text(500).nullable().default(null),
      expectedOpenAt:z.iso.datetime({offset:true}).nullable().default(null),revision:z.number().int().min(0)
    }).refine(v=>v.status==='open'||!!v.reason,{path:['reason'],message:'Alasan wajib.'}),input);
    return transaction(async c=>{
      const row = await owned(c,user.id,id,true,user.role==='admin');
      if (!row.published_version_id || row.archived_at) fail(409,'not_published','Destinasi belum terbit.');
      if (row.operational_revision!==change.revision) fail(409,'stale_revision','Status sudah berubah. Muat ulang.');
      const result = await c.query(`UPDATE destinations SET operational_status=$2, operational_reason=$3, expected_open_at=$4,
         operational_revision=operational_revision+1,status_updated_at=now() WHERE id=$1 RETURNING operational_revision,status_updated_at`,
        [id,change.status,change.status==='open'?null:change.reason,change.status==='open'?null:change.expectedOpenAt]);
      await c.query('INSERT INTO operation_status_history(destination_id,revision,author,status,reason,expected_open_at) VALUES($1,$2,$3,$4,$5,$6)',
        [id,result.rows[0].operational_revision,user.id,change.status,change.status==='open'?null:change.reason,change.status==='open'?null:change.expectedOpenAt]);
      await audit(c,user.id,'destination.status',id,{status:change.status,revision:result.rows[0].operational_revision});
      return result.rows[0];
    });
  }
}
