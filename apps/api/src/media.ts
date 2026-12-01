import { Controller, Delete, Get, Param, Post, Query, Req, Res } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { actor } from './auth';
import { owned } from './catalog';
import { db,transaction } from './db';
import { audit,fail,parse,text,uuid } from './http';
import { payload,put,stream } from './storage';

export const images=['image/jpeg','image/png','image/webp'];
const uploadParams=z.object({alt:text(300),cover:z.enum(['true','false']).default('false'),captions:z.string().max(8000).optional()});
const variant=z.enum(['file','thumbnail','captions']);
const mib=1024*1024;

@Controller()
export class MediaController {
  @Post('partner/destinations/:id/media')
  async upload(@Req() req:Request,@Param('id') id:string,@Query() query:unknown) {
    const user=await actor(req,'pokdarwis','admin');
    const meta=parse(uploadParams,query);
    await owned(db,user.id,id,false,user.role==='admin');
    const {data,mime}=await payload(req,[...images,'video/mp4'],req.is('video/mp4')?100*mib:10*mib);
    if (mime==='video/mp4' && !meta.captions?.match(/^WEBVTT\r?\n[\s\S]+?-->[\s\S]+/))
      fail(422,'captions_required','Video memerlukan caption WebVTT.');
    return transaction(async c=>{
      const dest=await owned(c,user.id,id,true,user.role==='admin');
      if(dest.archived_at) fail(409,'archived','Destinasi diarsipkan.');
      const draft=(await c.query("SELECT id FROM content_versions WHERE destination_id=$1 AND status='draft'",[id])).rows[0];
      if (!draft) fail(409,'no_draft','Buat draf terlebih dahulu.');
      if (Number((await c.query('SELECT count(*) n FROM destination_media WHERE version_id=$1',[draft.id])).rows[0].n)>=12)
        fail(422,'media_quota','Kuota 12 media per versi.');
      const key=randomUUID();
      await put('source/'+key,data,mime);
      const captions= mime==='video/mp4'?'captions/'+key:null;
      if (captions) await put(captions,Buffer.from(meta.captions!),'text/vtt');
      if (meta.cover==='true') await c.query('UPDATE destination_media SET cover=false WHERE version_id=$1',[draft.id]);
      const media=(await c.query(`INSERT INTO destination_media(version_id,source_key,captions_key,mime,alt,cover)
        VALUES($1,$2,$3,$4,$5,$6) RETURNING id,state`,[draft.id,'source/'+key,captions,mime,meta.alt,meta.cover==='true'])).rows[0];
      await audit(c,user.id,'media.upload',media.id);
      return media;
    });
  }
  @Delete('partner/destinations/:id/media/:media')
  async remove(@Req() req:Request,@Param('id') id:string,@Param('media') media:string) {
    const user=await actor(req,'pokdarwis','admin');
    return transaction(async c=>{
      const dest=await owned(c,user.id,id,true,user.role==='admin');
      if(dest.archived_at) fail(409,'archived','Destinasi diarsipkan.');
      if (!(await c.query(`DELETE FROM destination_media m USING content_versions v WHERE m.id=$1 AND m.version_id=v.id
        AND v.destination_id=$2 AND v.status='draft'`,[uuid(media),id])).rowCount) fail(404,'not_found','Media draf tidak ditemukan.');
      await audit(c,user.id,'media.delete',media);
      return {ok:true};
    });
  }
  @Get('partner/destinations/:id/media/:media/:variant')
  async privateFile(@Req() req:Request,@Res() res:Response,@Param('id') id:string,@Param('media') media:string,@Param('variant') type:string) {
    const user=await actor(req,'pokdarwis','admin');
    await owned(db,user.id,id,false,user.role==='admin');
    const row=(await db.query(`SELECT m.* FROM destination_media m JOIN content_versions v ON v.id=m.version_id
      WHERE m.id=$1 AND v.destination_id=$2 AND m.state IN ('pending_review','approved','rejected')`,[uuid(media),id])).rows[0];
    return this.send(row,type,res,req);
  }
  @Get('public/media/:media/:variant')
  async publicFile(@Req() req:Request,@Res() res:Response,@Param('media') media:string,@Param('variant') type:string) {
    const row=(await db.query(`SELECT m.* FROM destination_media m JOIN destinations d ON d.published_version_id=m.version_id
      WHERE m.id=$1 AND m.state='approved' AND d.archived_at IS NULL`,[uuid(media)])).rows[0];
    return this.send(row,type,res,req);
  }
  private async send(row: {object_key?:string;thumbnail_key?:string;captions_key?:string;mime:string}|undefined,type:string,res:Response,req:Request) {
    const kind=parse(variant,type);
    const key=kind==='file'?row?.object_key:kind==='thumbnail'?row?.thumbnail_key:row?.captions_key;
    if (!row||!key) fail(404,'not_found','Media tidak ditemukan.');
    const mime=kind==='captions'?'text/vtt':kind==='thumbnail'||row.mime!=='video/mp4'?'image/webp':'video/mp4';
    await stream(key,mime,res,req.get('range'));
  }
}
