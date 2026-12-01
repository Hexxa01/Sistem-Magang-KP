import {Body,Controller,Delete,Get,Param,Patch,Post,Query,Req} from '@nestjs/common';
import type {Request} from 'express';
import {z} from 'zod';
import {actor} from './auth';
import {db,transaction,type Connection} from './db';
import {fail,pagination,parse,text,uuid} from './http';

const item=z.object({
  destination_id:z.uuid(),visit_time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  duration_minutes:z.number().int().min(1).max(1440),notes:z.string().trim().max(1000).default('')
});
const plan=z.object({
  name:text(120),start_date:z.iso.date(),end_date:z.iso.date(),notes:z.string().trim().max(2000).default(''),
  days:z.array(z.object({date:z.iso.date(),items:z.array(item).max(20)})).max(31)
});
type Plan=z.infer<typeof plan>;

async function writeDays(c:Connection,id:string,data:Plan,previous:Set<string>){
  const length=(Date.parse(data.end_date)-Date.parse(data.start_date))/86400000;
  if(length<0||length>30||new Set(data.days.map(d=>d.date)).size!==data.days.length||
    data.days.some(d=>d.date<data.start_date||d.date>data.end_date)){
    fail(422,'invalid_dates','Periksa rentang perjalanan dan tanggal kunjungan.');
  }
  const ids=[...new Set(data.days.flatMap(day=>day.items.map(i=>i.destination_id)))].filter(key=>!previous.has(key));
  if(ids.length){
    const available=await c.query(`SELECT d.id FROM destinations d JOIN content_versions v ON v.id=d.published_version_id
      WHERE d.id=ANY($1::uuid[]) AND d.archived_at IS NULL AND v.status='published' FOR SHARE OF d,v`,[ids]);
    if(available.rowCount!==ids.length)fail(422,'unavailable','Destinasi pilihan belum tersedia.');
  }
  for(const day of data.days){
    const row=await c.query('INSERT INTO itinerary_days(itinerary_id,visit_date) VALUES($1,$2) RETURNING id',[id,day.date]);
    if(day.items.length) await c.query(`INSERT INTO itinerary_items(day_id,position,destination_id,visit_time,duration_minutes,notes)
      SELECT $1,(ordinality-1)::int,(value->>'destination_id')::uuid,(value->>'visit_time')::time,
      (value->>'duration_minutes')::int,value->>'notes' FROM jsonb_array_elements($2) WITH ORDINALITY`,
      [row.rows[0].id,JSON.stringify(day.items)]);
  }
}
const fields='id,name,start_date::text,end_date::text,notes,revision';

@Controller('itineraries')
export class ItineraryController {
  @Get()
  async list(@Req() req:Request,@Query() input:unknown){
    const user=await actor(req,'tourist');
    const {page,limit}=parse(pagination,input);
    const {rows}=await db.query(`SELECT ${fields} FROM itineraries WHERE user_id=$1 ORDER BY start_date DESC,id LIMIT $2 OFFSET $3`,[user.id,limit+1,(page-1)*limit]);
    return {items:rows.slice(0,limit),hasNext:rows.length>limit,page,limit};
  }

  @Get(':id')
  async read(@Req() req:Request,@Param('id') id:string){
    const user=await actor(req,'tourist');
    const {rows}=await db.query(`SELECT ${fields},COALESCE((SELECT jsonb_agg(jsonb_build_object('date',day.visit_date,'items',
      COALESCE((SELECT jsonb_agg(jsonb_build_object('destination_id',i.destination_id,'name',v.name,'visit_time',to_char(i.visit_time,'HH24:MI'),
      'duration_minutes',i.duration_minutes,'notes',i.notes,'price',v.price,'archived',d.archived_at IS NOT NULL OR v.id IS NULL,
      'status',CASE WHEN NOT v.demo THEN d.operational_status END) ORDER BY i.position) FROM itinerary_items i JOIN destinations d ON d.id=i.destination_id
      LEFT JOIN content_versions v ON v.id=d.published_version_id AND v.status='published' WHERE i.day_id=day.id),'[]'::jsonb))
      ORDER BY day.visit_date) FROM itinerary_days day WHERE day.itinerary_id=p.id),'[]'::jsonb) days
      FROM itineraries p WHERE p.id=$1 AND p.user_id=$2`,[uuid(id),user.id]);
    if(!rows.length)fail(404,'not_found','Perjalanan tidak ditemukan.');
    return rows[0];
  }

  @Post()
  async create(@Req() req:Request,@Body() input:unknown){
    const user=await actor(req,'tourist'),data=parse(plan,input);
    return transaction(async c=>{
      // Validate dates before PostgreSQL checks the header constraint.
      if(data.end_date<data.start_date||Date.parse(data.end_date)-Date.parse(data.start_date)>30*86400000)
        fail(422,'invalid_dates','Perjalanan harus berlangsung 1 hingga 31 hari.');
      const row=await c.query('INSERT INTO itineraries(user_id,name,start_date,end_date,notes) VALUES($1,$2,$3,$4,$5) RETURNING id,revision',
        [user.id,data.name,data.start_date,data.end_date,data.notes]);
      await writeDays(c,row.rows[0].id,data,new Set());
      return row.rows[0];
    });
  }

  @Patch(':id')
  async update(@Req() req:Request,@Param('id') key:string,@Body() input:unknown){
    const user=await actor(req,'tourist'),id=uuid(key),data=parse(plan.extend({revision:z.number().int().positive()}),input);
    return transaction(async c=>{
      const current=await c.query('SELECT revision FROM itineraries WHERE id=$1 AND user_id=$2 FOR UPDATE',[id,user.id]);
      if(!current.rowCount)fail(404,'not_found','Perjalanan tidak ditemukan.');
      if(current.rows[0].revision!==data.revision)fail(409,'stale_revision','Muat ulang perjalanan sebelum menyimpan.');
      const previous=await c.query('SELECT destination_id FROM itinerary_items i JOIN itinerary_days d ON i.day_id=d.id WHERE d.itinerary_id=$1',[id]);
      await c.query('DELETE FROM itinerary_days WHERE itinerary_id=$1',[id]);
      await writeDays(c,id,data,new Set(previous.rows.map(r=>r.destination_id)));
      return (await c.query('UPDATE itineraries SET name=$2,start_date=$3,end_date=$4,notes=$5,revision=revision+1 WHERE id=$1 RETURNING id,revision',
        [id,data.name,data.start_date,data.end_date,data.notes])).rows[0];
    });
  }

  @Delete(':id')
  async remove(@Req() req:Request,@Param('id') id:string){
    const user=await actor(req,'tourist');
    const result=await db.query('DELETE FROM itineraries WHERE id=$1 AND user_id=$2',[uuid(id),user.id]);
    if(!result.rowCount)fail(404,'not_found','Perjalanan tidak ditemukan.');
    return {ok:true};
  }
}
