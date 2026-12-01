import { Body,Controller,Get,Param,Patch,Post,Query,Req,Res } from '@nestjs/common';
import type {Request,Response} from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { actor,digest,email,opaque,partnerKind,sendLink } from './auth';
import { db,transaction,type Connection } from './db';
import { audit,fail,notification,pagination,parse,text,uuid } from './http';
import { images } from './media';
import { payload,put,stream } from './storage';

const state=z.enum(['draft','submitted','under_review','returned','approved','rejected','suspended']);
const editable=['draft','returned'];
async function application(c:Connection,id:string,user:string|null,lock=false) {
  const row=(await c.query(`SELECT v.*,o.name,o.kind FROM verification_requests v JOIN organizations o ON o.id=v.organization_id
    WHERE v.id=$1 AND ($2::uuid IS NULL OR v.applicant=$2) ${lock?'FOR UPDATE OF v,o':''}`,[uuid(id),user])).rows[0];
  if (!row) fail(404,'not_found','Pengajuan tidak ditemukan.');
  return row;
}
const documents=(id:string)=>db.query('SELECT id,mime,size_bytes FROM verification_documents WHERE request_id=$1 ORDER BY id',[id]).then(r=>r.rows);
const ok={ok:true};

@Controller()
export class PartnerController {
  @Get('partner/applications')
  async list(@Req() req:Request) {
    const user=await actor(req);
    return (await db.query(`SELECT v.id,v.organization_id,v.description,v.status,v.reason,v.updated_at,o.name,o.kind
      FROM verification_requests v JOIN organizations o ON o.id=v.organization_id WHERE v.applicant=$1 ORDER BY v.updated_at DESC,v.id`,[user.id])).rows;
  }
  @Get('partner/profile')
  async profile(@Req() req:Request) {
    const user=await actor(req);
    return (await db.query(`SELECT o.id,o.name,o.kind,o.status FROM organizations o JOIN organization_members m ON m.organization_id=o.id
      WHERE m.user_id=$1 ORDER BY o.name,o.id`,[user.id])).rows;
  }
  @Post('partner/applications')
  async create(@Req() req:Request,@Body() input:unknown) {
    const user=await actor(req,'tourist','pokdarwis','umkm','guide');
    const v=parse(z.object({name:text(150),kind:partnerKind,description:text(4000)}),input);
    return transaction(async c=>{
      await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[user.id]);
      if ((await c.query(`SELECT 1 FROM verification_requests v JOIN organizations o ON o.id=v.organization_id
        WHERE v.applicant=$1 AND o.kind=$2 AND v.status NOT IN ('rejected')`,[user.id,v.kind])).rowCount)
        fail(409,'application_exists','Pengajuan untuk jenis mitra ini sudah tersedia.');
      const org=(await c.query('INSERT INTO organizations(name,kind) VALUES($1,$2) RETURNING id',[v.name,v.kind])).rows[0];
      await c.query('INSERT INTO organization_members VALUES($1,$2)',[org.id,user.id]);
      const row=(await c.query('INSERT INTO verification_requests(organization_id,applicant,description) VALUES($1,$2,$3) RETURNING id,organization_id',[org.id,user.id,v.description])).rows[0];
      await audit(c,user.id,'verification.draft',row.id);
      return row;
    });
  }
  @Post('partner/invitations/accept')
  async accept(@Req() req:Request,@Body() input:unknown) {
    const user=await actor(req,'tourist','pokdarwis','umkm','guide');
    const {token}=parse(z.object({token:z.string().regex(/^[\w-]{43}$/)}),input);
    return transaction(async c=>{
      await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[user.id]);
      const invite=(await c.query(`UPDATE invitations SET consumed_at=now() WHERE hash=$1 AND email=$2 AND
        expires_at>now() AND consumed_at IS NULL RETURNING kind`,[digest(token),user.email])).rows[0];
      if (!invite) fail(422,'invalid_invitation','Undangan tidak berlaku.');
      if ((await c.query(`SELECT 1 FROM verification_requests v JOIN organizations o ON o.id=v.organization_id
        WHERE v.applicant=$1 AND o.kind=$2 AND v.status<>'rejected'`,[user.id,invite.kind])).rowCount)
        fail(409,'application_exists','Pengajuan untuk jenis mitra ini sudah tersedia.');
      const org=(await c.query('INSERT INTO organizations(name,kind) VALUES($1,$2) RETURNING id',[user.name,invite.kind])).rows[0];
      await c.query('INSERT INTO organization_members VALUES($1,$2)',[org.id,user.id]);
      const row=(await c.query('INSERT INTO verification_requests(organization_id,applicant) VALUES($1,$2) RETURNING id,organization_id',[org.id,user.id])).rows[0];
      await audit(c,user.id,'invitation.accept',row.id);
      return row;
    });
  }
  @Get('partner/applications/:id')
  async detail(@Req() req:Request,@Param('id') id:string) {
    const user=await actor(req);
    return {...await application(db,id,user.id),documents:await documents(id)};
  }
  @Patch('partner/applications/:id')
  async edit(@Req() req:Request,@Param('id') id:string,@Body() input:unknown) {
    const user=await actor(req);
    const v=parse(z.object({name:text(150),description:text(4000)}),input);
    return transaction(async c=>{
      const row=await application(c,id,user.id,true);
      if (!editable.includes(row.status)) fail(409,'not_editable','Pengajuan tidak dapat diubah.');
      await c.query('UPDATE organizations SET name=$2 WHERE id=$1',[row.organization_id,v.name]);
      await c.query('UPDATE verification_requests SET description=$2,updated_at=now() WHERE id=$1',[id,v.description]);
      await audit(c,user.id,'verification.edit',id);
      return ok;
    });
  }
  @Post('partner/applications/:id/documents')
  async upload(@Req() req:Request,@Param('id') id:string) {
    const user=await actor(req);
    await application(db,id,user.id);
    const {data,mime}=await payload(req,[...images,'application/pdf'],10*1024*1024);
    return transaction(async c=>{
      const row=await application(c,id,user.id,true);
      if (!editable.includes(row.status)) fail(409,'not_editable','Pengajuan tidak dapat diubah.');
      if (Number((await c.query('SELECT count(*) n FROM verification_documents WHERE request_id=$1',[id])).rows[0].n)>=5)
        fail(422,'document_quota','Kuota lima berkas per pengajuan.');
      const key='verification/'+randomUUID();
      await put(key,data,mime);
      const result=(await c.query('INSERT INTO verification_documents(request_id,object_key,mime,size_bytes) VALUES($1,$2,$3,$4) RETURNING id',[id,key,mime,data.length])).rows[0];
      await audit(c,user.id,'verification.document_upload',id);
      return result;
    });
  }
  @Post('partner/applications/:id/submit')
  async submit(@Req() req:Request,@Param('id') id:string) {
    const user=await actor(req);
    return transaction(async c=>{
      const row=await application(c,id,user.id,true);
      if (!editable.includes(row.status)) fail(409,'not_editable','Pengajuan tidak dapat dikirim.');
      if (!row.description || !(await c.query('SELECT 1 FROM verification_documents WHERE request_id=$1',[id])).rowCount)
        fail(422,'incomplete','Lengkapi deskripsi dan dokumen bukti.');
      await c.query("UPDATE verification_requests SET status='submitted',reason=NULL,updated_at=now() WHERE id=$1",[id]);
      await audit(c,user.id,'verification.submit',id);
      return ok;
    });
  }
  @Post('admin/invitations')
  async invite(@Req() req:Request,@Body() input:unknown) {
    const user=await actor(req,'admin');
    const v=parse(z.object({email,kind:partnerKind}),input);
    const token=opaque();
    const id=await transaction(async c=>{
      const row=(await c.query(`INSERT INTO invitations(email,kind,hash,expires_at,inviter)
        VALUES($1,$2,$3,now()+interval '7 days',$4) RETURNING id`,[v.email,v.kind,digest(token),user.id])).rows[0];
      await audit(c,user.id,'invitation.create',row.id,{kind:v.kind});
      return row.id;
    });
    await sendLink(v.email,'Undangan mitra Rancak Trip','/undangan',token);
    return {id};
  }
  @Get('admin/verifications')
  async queue(@Req() req:Request,@Query() input:unknown) {
    await actor(req,'admin');
    const p=parse(pagination.extend({status:state.optional()}),input);
    const {rows}=await db.query(`SELECT v.id,v.status,v.updated_at,o.name,o.kind FROM verification_requests v
      JOIN organizations o ON o.id=v.organization_id WHERE ($1::text IS NULL OR v.status=$1)
      ORDER BY CASE WHEN v.status IN ('submitted','under_review') THEN 0 ELSE 1 END,v.updated_at DESC,v.id LIMIT $2 OFFSET $3`,[p.status??null,p.limit+1,(p.page-1)*p.limit]);
    return {items:rows.slice(0,p.limit),page:p.page,limit:p.limit,hasNext:rows.length>p.limit};
  }
  @Get('admin/verifications/:id')
  async review(@Req() req:Request,@Param('id') id:string) {
    await actor(req,'admin');
    return {...await application(db,id,null),documents:await documents(id)};
  }
  @Get('admin/verifications/:id/documents/:doc')
  async document(@Req() req:Request,@Res() res:Response,@Param('id') id:string,@Param('doc') doc:string) {
    const user=await actor(req,'admin');
    const row=(await db.query('SELECT object_key,mime FROM verification_documents WHERE request_id=$1 AND id=$2',[uuid(id),uuid(doc)])).rows[0];
    if (!row) fail(404,'not_found','Bukti tidak ditemukan.');
    await audit(db,user.id,'verification.document_read',id);
    await stream(row.object_key,row.mime,res,undefined,true);
  }
  @Post('admin/verifications/:id/decision')
  async decide(@Req() req:Request,@Param('id') id:string,@Body() input:unknown) {
    const user=await actor(req,'admin');
    const v=parse(z.object({status:z.enum(['under_review','returned','rejected','approved','suspended']),reason:text(1000).optional()})
      .refine(v=>!['returned','rejected','suspended'].includes(v.status)||!!v.reason,{path:['reason'],message:'Alasan wajib.'}),input);
    return transaction(async c=>{
      const row=await application(c,id,null,true);
      const allowed:Record<string,string[]>={
        submitted:['under_review','returned','rejected','approved'],
        under_review:['returned','rejected','approved'],approved:['suspended'],suspended:['approved']
      };
      if (!allowed[row.status]?.includes(v.status)) fail(409,'invalid_transition','Status pengajuan telah berubah.');
      await c.query('UPDATE verification_requests SET status=$2,reason=$3,reviewer=$4,updated_at=now() WHERE id=$1',[id,v.status,v.reason??null,user.id]);
      if (v.status==='approved') {
        await c.query("UPDATE organizations SET status='approved' WHERE id=$1",[row.organization_id]);
        await c.query('INSERT INTO user_roles SELECT user_id,$2 FROM organization_members WHERE organization_id=$1 ON CONFLICT DO NOTHING',[row.organization_id,row.kind]);
      }
      if (v.status==='suspended') {
        await c.query("UPDATE organizations SET status='suspended' WHERE id=$1",[row.organization_id]);
        await c.query('DELETE FROM sessions WHERE role=$2 AND user_id IN (SELECT user_id FROM organization_members WHERE organization_id=$1)',[row.organization_id,row.kind]);
      }
      const labels={under_review:'sedang ditinjau',returned:'dikembalikan',rejected:'ditolak',approved:'disetujui',suspended:'ditangguhkan'};
      await notification(c,row.applicant,`Pengajuan ${row.name} ${labels[v.status]}.${v.reason?' '+v.reason:''}`);
      await audit(c,user.id,'verification.'+v.status,id,{previous:row.status});
      return ok;
    });
  }
}
