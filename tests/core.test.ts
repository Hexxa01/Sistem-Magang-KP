import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import test from 'node:test';
import argon2 from 'argon2';
import sharp from 'sharp';
import {db} from '../apps/api/src/db';
import {encryptMfa,totp} from '../apps/api/src/mfa';
import {validMapUrl} from '../apps/api/src/catalog';
import {signature} from '../apps/api/src/storage';

const base=process.env.TEST_API_URL||'http://127.0.0.1:4000/v3';
const mail=process.env.TEST_MAIL_URL||'http://127.0.0.1:8025';
const run=randomUUID().slice(0,8);
const accountPassword=randomBytes(20).toString('hex');
const valid=['https://www.google.com/maps/place/Padang','https://maps.google.com/maps/search/?api=1&query=Padang'];
const invalid=['http://www.google.com/maps/place/Padang','https://www.google.com.evil.test/maps/place/Padang','https://www.google.com/url?q=https://example.org','https://www.google.com/maps/place/?redirect=https://example.org','https://user@www.google.com/maps/dir/'];
test('unit · Google Maps validation',()=>{for(const url of valid)assert.equal(validMapUrl(url),true);for(const url of invalid)assert.equal(validMapUrl(url),false);});
test('unit · TOTP RFC vector and upload signature',()=>{assert.equal(totp(Buffer.from('12345678901234567890'),1),'287082');assert.equal(signature(Buffer.from('<svg>')),'');assert.equal(signature(Buffer.from('89504e470d0a1a0a','hex')),'image/png');});

type Tokens={accessToken:string;refreshToken:string};
async function request<T=Record<string,unknown>>(path:string,status:number,options:{method?:string;body?:unknown;auth?:Tokens;headers?:Record<string,string>}={}):Promise<T> {
  const response=await fetch(base+path,{
    method:options.method||'GET',headers:{
      'X-Rancak-Client':'native',...(options.auth?{Authorization:'Bearer '+options.auth.accessToken}:{}),
      ...(options.body!==undefined?{'Content-Type':'application/json'}:{}),...options.headers},
    body:options.body===undefined?undefined:options.body instanceof Uint8Array?new Uint8Array(options.body):JSON.stringify(options.body)
  });
  const json=response.headers.get('content-type')?.includes('json');
  const data=json?await response.json():Buffer.from(await response.arrayBuffer());
  assert.equal(response.status,status,`${options.method||'GET'} ${path} ${JSON.stringify(data).slice(0,500)}`);
  return data as T;
}
function post<T=Record<string,unknown>>(path:string,body:unknown,auth?:Tokens,status=201){return request<T>(path,status,{method:'POST',body,auth});}
function patch<T=Record<string,unknown>>(path:string,body:unknown,auth?:Tokens,status=200){return request<T>(path,status,{method:'PATCH',body,auth});}
async function token(address:string,subject:string){
  for(let n=0;n<20;n++){
    const response=await fetch(mail+'/api/v1/search?query='+encodeURIComponent('to:'+address));
    assert.ok(response.ok);
    const row=(await response.json()).messages.find((m:{Subject:string})=>m.Subject===subject);
    if(row){
      const details=await fetch(mail+'/api/v1/message/'+row.ID).then(r=>r.json());
      const link=new URL(details.Text.trim());
      assert.equal(link.search,'');
      return new URLSearchParams(link.hash.slice(1)).get('token')!;
    }
    await new Promise(r=>setTimeout(r,250));
  }
  throw Error('Pesan lokal belum diterima.');
}
const address=(name:string)=>`${name}.${run}@example.test`;
async function register(name:string,invitation?:string) {
  const email=address(name);
  await post('/auth/register',{email,password:accountPassword,name,...(invitation?{invitation}:{})});
  const verify=await token(email,'Verifikasi email Rancak Trip');
  await post('/auth/verify',{token:verify});
  return post<Tokens>('/auth/login',{email,password:accountPassword});
}

test('integration · API / PostgreSQL / S3 / SMTP',async t=>{
  let admin:Tokens,person:Tokens,other:Tokens,partner:Tokens,partner2:Tokens;
  let first:{id:string;organization_id:string},second:{id:string;organization_id:string},reject:{id:string};
  let destination:{id:string;version_id:string},media:{id:string},video:{id:string},dbVideo:Buffer;
  let draftBody:Record<string,unknown>;
  const adminSecret=randomBytes(20);
  const adminEmail=address('admin');
  const png=await sharp({create:{width:48,height:48,channels:3,background:'#174c3c'}}).png().toBuffer();
  const {execFileSync}=await import('node:child_process');
  dbVideo=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=green:s=64x64:d=0.5','-c:v','libx264','-pix_fmt','yuv420p','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1']);

  await t.test('readiness, deterministic pagination and unauthenticated reads',async()=>{
    await request('/health/ready',200);
    const data=await request<{items:{id:string;demo:boolean}[];hasNext:boolean}>('/public/destinations?limit=2&q=harau',200);
    assert.equal(data.items.length,1);
    assert.equal(data.items[0].demo,true);
    const suggestions=await request<{items:{recommendation_reason:string}[]}>('/public/recommendations?q=harau',200);
    assert.equal(suggestions.items[0].recommendation_reason,'Sesuai kata kunci pencarian');
    await request('/admin/users',401);
    await request('/partner/destinations',401);
    await request('/public/destinations?sort=invalid',422);
  });
  await t.test('verified registration, unique email, one-time reset and session revocation',async()=>{
    person=await register('pokdarwis-a');
    other=await register('pokdarwis-b');
    await post('/auth/register',{email:address('pokdarwis-a'),password:accountPassword,name:'Duplikat'},undefined,409);
    await post('/auth/reset/request',{email:address('pokdarwis-a')});
    const reset=await token(address('pokdarwis-a'),'Atur ulang kata sandi Rancak Trip');
    const nextPassword=randomBytes(28).toString('base64url');
    await post('/auth/reset',{password:nextPassword,token:reset});
    await post('/auth/reset',{password:nextPassword,token:reset},undefined,422);
    await request('/auth/me',401,{auth:person});
    await post('/auth/refresh',{refreshToken:person.refreshToken},undefined,401);
    person=await post<Tokens>('/auth/login',{email:address('pokdarwis-a'),password:nextPassword});
    const obsolete=person;
    person=await post<Tokens>('/auth/refresh',{refreshToken:obsolete.refreshToken});
    await post('/auth/refresh',{refreshToken:obsolete.refreshToken},undefined,401);
    const extra=await post<Tokens>('/auth/login',{email:address('pokdarwis-a'),password:nextPassword});
    const me=await request<{session_id:string}>('/auth/me',200,{auth:extra});
    await request('/auth/sessions/'+me.session_id,200,{method:'DELETE',auth:person});
    await post('/auth/refresh',{refreshToken:extra.refreshToken},undefined,401);
  });
  await t.test('favorites are unique, private and removable only by the owner',async()=>{
    const catalog=await request<{items:{id:string}[]}>('/public/destinations?q=harau',200);
    const path='/favorites/'+catalog.items[0].id;
    const list=(auth:Tokens)=>request<{items:{id:string}[]}>('/favorites',200,{auth});
    await request('/favorites',401);
    await Promise.all([post(path,{},person),post(path,{},person)]);
    assert.deepEqual((await list(other)).items,[]);
    await request(path,200,{method:'DELETE',auth:other});
    assert.deepEqual((await list(person)).items.map(row=>row.id),[catalog.items[0].id]);
    await post('/favorites/'+randomUUID(),{},person,404);
    await request(path,200,{method:'DELETE',auth:person});
    assert.deepEqual((await list(person)).items,[]);
  });
  await t.test('private itinerary revisions, dates, atomic edits and ownership',async()=>{
    const catalog=await request<{items:{id:string}[]}>('/public/destinations?q=harau',200);
    const stop={destination_id:catalog.items[0].id,visit_time:'09:30',duration_minutes:60};
    const plan={name:'Perjalanan contoh',start_date:'2026-12-01',end_date:'2026-12-02',days:[{date:'2026-12-02',items:[stop]}]};
    await post('/itineraries',{...plan,end_date:'2026-11-30'},person,422);
    const saved=await post<{id:string;revision:number}>('/itineraries',plan,person);
    const path='/itineraries/'+saved.id;
    await request(path,404,{auth:other});
    await request(path,404,{auth:other,method:'DELETE'});
    await patch(path,{...plan,revision:1},other,404);
    await patch(path,{...plan,revision:1,days:[{date:'2026-12-03',items:[]}]},person,422);
    const read=await request<{days:{items:{visit_time:string}[]}[]}>(path,200,{auth:person});
    assert.equal(read.days[0].items[0].visit_time,'09:30');
    assert.equal((await patch(path,{...plan,revision:1},person)).revision,2);
    await patch(path,{...plan,revision:1},person,409);
    await request(path,200,{auth:person,method:'DELETE'});
    await request(path,404,{auth:person});
  });
  await t.test('admin MFA is required, one-time, and browser CSRF is checked',async()=>{
    const added=await db.query("INSERT INTO users(email,password_hash,name,verified_at,mfa_secret) VALUES($1,$2,'Test Admin',now(),$3) RETURNING id",
      [adminEmail,await argon2.hash(accountPassword),encryptMfa(adminSecret)]);
    await db.query("INSERT INTO user_roles VALUES($1,'admin')",[added.rows[0].id]);
    await post('/auth/login',{email:adminEmail,password:accountPassword},undefined,401);
    const code=totp(adminSecret);
    admin=await post<Tokens>('/auth/login',{email:adminEmail,password:accountPassword,code});
    await post('/auth/login',{email:adminEmail,password:accountPassword,code},undefined,401);
    await request('/admin/users',403,{auth:person});
    await request('/auth/logout',403,{method:'POST',headers:{Origin:'https://invalid.example',Cookie:'rt_access=test'}});
    await request('/auth/logout',403,{method:'POST',headers:{Cookie:'rt_access=test'}});
  });
  await t.test('three partner kinds, self-onboarding, invitation and all decision states',async()=>{
    first=await post('/partner/applications',{name:'Pengelola A '+run,kind:'pokdarwis',description:'Bukti contoh otomatis.'},person);
    second=await post('/partner/applications',{name:'Pengelola B '+run,kind:'pokdarwis',description:'Bukti contoh otomatis.'},other);
    await post('/auth/role',{role:'pokdarwis'},person,403);
    await request('/partner/applications/'+first.id,404,{auth:other});
    await post('/admin/invitations',{email:address('guide'),kind:'guide'},admin);
    const invite=await token(address('guide'),'Undangan mitra Rancak Trip');
    const guide=await register('guide',invite);
    await post('/partner/invitations/accept',{token:invite},guide,422);
    const guided=await request<{id:string;kind:string}[]>('/partner/applications',200,{auth:guide});
    assert.equal(guided[0].kind,'guide');
    reject=await post('/partner/applications',{name:'UMKM '+run,kind:'umkm',description:'Bukti contoh UMKM.'},other);
    for(const [id,owner] of [[first.id,person],[second.id,other],[reject.id,other]] as const){
      const document=await request<{id:string}>('/partner/applications/'+id+'/documents',201,{method:'POST',body:png,auth:owner,headers:{'Content-Type':'image/png'}});
      await request('/admin/verifications/'+id+'/documents/'+document.id,403,{auth:other});
      const result=await request<Buffer>('/admin/verifications/'+id+'/documents/'+document.id,200,{auth:admin});
      assert.deepEqual(result,png);
      await post('/partner/applications/'+id+'/submit',{},owner);
    }
    const decision=(id:string,status:string,reason?:string,expect=201)=>post('/admin/verifications/'+id+'/decision',{status,...(reason?{reason}:{})},admin,expect);
    await decision(first.id,'under_review');
    await decision(first.id,'returned',undefined,422);
    await decision(first.id,'returned','Tambahkan penjelasan.');
    await patch('/partner/applications/'+first.id,{name:'Pengelola A '+run,description:'Dokumen dan penjelasan dilengkapi.'},person);
    await post('/partner/applications/'+first.id+'/submit',{},person);
    await decision(first.id,'approved');
    await decision(second.id,'approved');
    await decision(reject.id,'rejected','Bukti tidak sesuai.');
    partner=await post<Tokens>('/auth/role',{role:'pokdarwis'},person);
    partner2=await post<Tokens>('/auth/role',{role:'pokdarwis'},other);
  });
  await t.test('draft, ownership, coordinate and safe URL validation',async()=>{
    const regions=await request<{id:string}[]>('/public/master/regions',200);
    const categories=await request<{id:string}[]>('/public/master/categories',200);
    draftBody={organization_id:first.organization_id,name:'Destinasi Uji '+run,
      address:'Alamat fiktif untuk pengujian',description:'Fixture terisolasi untuk pengujian API.',
      category_id:categories[0].id,region_id:regions[0].id,latitude:-0.5,longitude:100.5,
      maps_url:valid[0],phone:'+620000000000',whatsapp:'+620000000001',price:1000};
    await post('/partner/destinations',{...draftBody,latitude:97},partner,422);
    await post('/partner/destinations',{...draftBody,maps_url:invalid[2]},partner,422);
    await post('/partner/destinations',draftBody,partner2,404);
    destination=await post('/partner/destinations',draftBody,partner);
    await request('/public/destinations/'+destination.id,404);
    await request('/partner/destinations/'+destination.id,404,{auth:partner2});
    await patch('/partner/destinations/'+destination.id,draftBody,partner2,404);
    await request('/analytics/summary?organization='+first.organization_id,404,{auth:partner2});
  });
  await t.test('optimistic draft editing, owned history and discarding only the draft',async()=>{
    const created=await post<{id:string;version_id:string}>('/partner/destinations',draftBody,partner);
    const path='/partner/destinations/'+created.id;
    await patch(path,{...draftBody,name:'Sunting Uji '+run,expected_edit_revision:0},partner);
    await patch(path,{...draftBody,expected_edit_revision:0},partner,409);
    const edited=await request<{name:string}>(path+'/versions/'+created.version_id,200,{auth:partner});
    assert.equal(edited.name,'Sunting Uji '+run);
    await request(path+'/versions/'+created.version_id,404,{auth:partner2});
    await request(path+'/draft',200,{method:'DELETE',auth:partner});
    await request('/public/destinations/'+created.id,404);
    assert.equal((await request<{status:string}>(path+'/versions/'+created.version_id,200,{auth:partner})).status,'discarded');
  });
  await t.test('media signature, size, private processing, thumbnails and atomic approval',async()=>{
    const path='/partner/destinations/'+destination.id;
    await request(path+'/media?alt=Fake',422,{method:'POST',body:Buffer.from('not an image'),auth:partner,headers:{'Content-Type':'image/png'}});
    await request(path+'/media?alt=Big',413,{method:'POST',body:Buffer.alloc(10*1024*1024+1),auth:partner,headers:{'Content-Type':'image/png'}});
    media=await request(path+'/media?alt=Ilustrasi+uji&cover=true',201,{method:'POST',body:png,auth:partner,headers:{'Content-Type':'image/png'}});
    const captions='WEBVTT\n\n00:00:00.000 --> 00:00:00.500\nUji';
    video=await request(path+'/media?alt=Video+uji&caption=1&captions='+encodeURIComponent(captions),201,{method:'POST',body:dbVideo,auth:partner,headers:{'Content-Type':'video/mp4'}});
    await request('/public/media/'+media.id+'/thumbnail',404);
    await request(path+'/media/'+media.id+'/thumbnail',404,{auth:partner2});
    for(let i=0;i<35;i++){
      const data=await request<{latest:{media:{state:string;failure:string}[]}}>(path,200,{auth:partner});
      assert.equal(data.latest.media.some(m=>m.state==='failed'),false);
      if(data.latest.media.every(m=>m.state==='pending_review'))break;
      assert.ok(i<34,'Worker did not finish');
      await new Promise(r=>setTimeout(r,500));
    }
    await request<Buffer>(path+'/media/'+media.id+'/thumbnail',200,{auth:partner}).then(b=>assert.equal(signature(b),'image/webp'));
    await post(path+'/submit',{},partner);
    await request('/public/media/'+media.id+'/file',404);
    await post('/admin/content/'+destination.id+'/decision',{version_id:destination.version_id,status:'published'},admin,422);
    const decisions={version_id:destination.version_id,status:'published',media:[{id:media.id,approve:true},{id:video.id,approve:true}]};
    const results=await Promise.all([1,2].map(()=>fetch(base+'/admin/content/'+destination.id+'/decision',{
      method:'POST',headers:{Authorization:'Bearer '+admin.accessToken,'Content-Type':'application/json'},body:JSON.stringify(decisions)
    })));
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    await request('/public/media/'+media.id+'/thumbnail',200);
    await request('/public/media/'+video.id+'/file',206,{headers:{Range:'bytes=0-31'}});
    const captionsResponse=await request<Buffer>('/public/media/'+video.id+'/captions',200);
    assert.equal(captionsResponse.toString(),captions);
  });
  await t.test('public old version, status independent, scoped statistics and reports',async()=>{
    const publicPath='/public/destinations/'+destination.id,partnerPath='/partner/destinations/'+destination.id;
    const old=await request<{name:string;phone:string;whatsapp:string;maps_url:string}>(publicPath,200);
    assert.equal(old.name,draftBody.name);assert.equal(old.phone,draftBody.phone);assert.equal(old.whatsapp,draftBody.whatsapp);assert.equal(old.maps_url,valid[0]);
    const revision=await patch<{version_id:string}>(partnerPath,{...draftBody,name:'Revisi Uji '+run},partner);
    await post(partnerPath+'/submit',{},partner);
    assert.equal((await request<{name:string}>(publicPath,200)).name,old.name);
    await patch(partnerPath+'/status',{status:'closed',revision:0},partner,422);
    await patch(partnerPath+'/status',{status:'closed',reason:'Uji perawatan',revision:0},partner);
    await patch(partnerPath+'/status',{status:'open',revision:0},partner,409);
    assert.equal((await request<{operational_status:string}>(publicPath,200)).operational_status,'closed');
    assert.equal((await request<{items:unknown[]}>('/public/recommendations?q='+run,200)).items.length,0);
    await post('/admin/content/'+destination.id+'/decision',{version_id:revision.version_id,status:'published'},admin);
    const newest=await request<{operational_status:string;name:string}>(publicPath,200);
    assert.equal(newest.operational_status,'closed');assert.equal(newest.name,'Revisi Uji '+run);
    const map=await request<{pins:{id:string}[]}>('/public/map?q='+run,200);assert.equal(map.pins[0].id,destination.id);
    await post(publicPath+'/events',{kind:'view'});
    await post(publicPath+'/events',{kind:'whatsapp'});
    const summary=await request<{views:number;contact_clicks:number}>('/analytics/summary?organization='+first.organization_id,200,{auth:partner});
    assert.deepEqual([summary.views,summary.contact_clicks],[1,1]);
    const separate=await request<{views:number;destinations:number}>('/analytics/summary',200,{auth:partner2});
    assert.deepEqual([separate.views,separate.destinations],[0,0]);
    await post(publicPath+'/reports',{message:'Data yang salah pada fixture '+run});
    const reports=await request<{items:{id:string;message:string}[]}>('/admin/reports?status=open',200,{auth:admin});
    await patch('/admin/reports/'+reports.items.find(r=>r.message.includes(run))!.id,{status:'resolved',resolution:'Divalidasi oleh tes.'},admin);
    const notices=await request<{items:{id:string}[]}>('/notifications',200,{auth:partner});
    await patch('/notifications/'+notices.items[0].id,{},partner2,404);
    await patch('/notifications/'+notices.items[0].id,{},partner);
    await post('/admin/content/'+destination.id+'/archive',{reason:'Arsip fixture'},admin);
    await request(publicPath,404);
    await request('/public/media/'+media.id+'/file',404);
    await post('/admin/verifications/'+first.id+'/decision',{status:'suspended',reason:'Uji suspensi.'},admin);
    await request('/partner/destinations',401,{auth:partner});
    await post('/auth/refresh',{refreshToken:partner.refreshToken},undefined,401);
  });
  await t.test('rate limiting rejects excess reset attempts',async()=>{
    const codes=[];
    for(let i=0;i<17;i++){
      const response=await fetch(base+'/auth/reset/request',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      codes.push(response.status);
      await response.arrayBuffer();
    }
    assert.ok(codes.includes(429));
    assert.ok(codes.every(code=>code===422||code===429));
  });
});
test.after(async()=>{
  await db.query(`UPDATE destinations SET archived_at=now() WHERE archived_at IS NULL AND organization_id IN
    (SELECT id FROM organizations WHERE name=$1)`,['Pengelola A '+run]);
  await db.end();
});
