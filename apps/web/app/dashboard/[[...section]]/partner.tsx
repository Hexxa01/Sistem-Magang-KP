'use client';
import Link from 'next/link';
import {useState} from 'react';
import {TaskForm,roles} from '../../[screen]/view';
import {api,dateID,send,type Master,type Detail} from '../../client';
import {Data,Listing,Status,Table} from './shared';

export type Organization={id:string;name:string;kind:string;status:string};
export type Application={id:string;name:string;kind:string;description:string;status:string;reason:string|null;updated_at:string;documents:{id:string;mime:string;size_bytes:number}[]};
export const partnerChoices=<><option value="pokdarwis">Pokdarwis</option><option value="umkm">UMKM</option><option value="guide">Pemandu wisata</option></>;
type DestinationRow={id:string;name:string;status:string;reason:string|null;archived_at:string|null};
export type Content={id:string;version:number;edit_revision:number;name:string;description:string;address:string;region_id:string;category_id:string;price:number|null;latitude:number|null;longitude:number|null;maps_url:string|null;phone:string|null;whatsapp:string|null;facilities:string[];hours:Detail['hours'];status:string;reason:string|null;media:{id:string;state:string;mime:string;alt:string;cover:boolean;has_captions:boolean;failure:string|null}[]};
export type Destination={destination:{id:string;published_version_id:string|null;archived_at:string|null;operational_status:string;operational_reason:string|null;operational_revision:number;expected_open_at:string|null};history:{id:string;version:number;status:string;reason:string|null;updated_at:string}[];latest:Content;published:Content|null};
const days=['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu','Minggu'];

export function Applications(){
  return <Data<Application[]> path="/partner/applications">{(data,reload)=><><Table headers={['Mitra','Jenis','Status','Tindakan']} rows={data.map(a=>[a.name,roles[a.kind],<Status key="status" value={a.status}/>,<Link key="link" href={'/dashboard/pengajuan/'+a.id}>Buka pengajuan</Link>])}/>
    <div className="panel"><h2>Daftar sebagai mitra</h2><TaskForm label="Buat pengajuan" submit={async v=>{await api('/partner/applications',send('POST',Object.fromEntries(v)));reload();}}>
      <label>Nama organisasi atau mitra<input name="name" required maxLength={150}/></label><label>Jenis<select name="kind">{partnerChoices}</select></label><label>Deskripsi<textarea name="description" required maxLength={4000}/></label>
    </TaskForm></div></>}</Data>;
}
export function ApplicationDetail({id,admin=false}:{id:string;admin?:boolean}){
  return <Data<Application> path={(admin?'/admin/verifications/':'/partner/applications/')+id}>{(a,reload)=>{
    const editable=!admin&&['draft','returned'].includes(a.status);
    const choices:Record<string,string[]>={submitted:['under_review','returned','rejected','approved'],under_review:['returned','rejected','approved'],approved:['suspended'],suspended:['approved']};
    return <><Link href={admin?'/dashboard/verifikasi':'/dashboard/pengajuan'}>← Kembali ke daftar</Link><div className="panel"><h2>{a.name}</h2><p>{roles[a.kind]} · <Status value={a.status}/></p><p className="preserve">{a.description||'Deskripsi belum diisi.'}</p>{a.reason&&<p className="notice">{a.reason}</p>}
    <h3>Dokumen privat</h3>{a.documents.length?<ul>{a.documents.map((d,i)=><li key={d.id}>{admin?<a href={'/v3/admin/verifications/'+id+'/documents/'+d.id}>Unduh bukti {i+1}</a>:'Bukti '+(i+1)} · {Math.ceil(d.size_bytes/1024)} KB</li>)}</ul>:<p>Belum ada bukti.</p>}</div>
    {editable&&<><div className="panel"><h3>Perbarui pengajuan</h3><TaskForm submit={async v=>{await api('/partner/applications/'+id,send('PATCH',Object.fromEntries(v)));reload();}}><label>Nama<input name="name" defaultValue={a.name} required maxLength={150}/></label><label>Deskripsi<textarea name="description" defaultValue={a.description} required maxLength={4000}/></label></TaskForm></div>
    <div className="panel"><h3>Unggah bukti</h3><TaskForm label="Unggah bukti" submit={async v=>{const file=v.get('file') as File;await api('/partner/applications/'+id+'/documents',{method:'POST',body:file,headers:{'Content-Type':file.type}});reload();}}>
      <label>Dokumen (PDF, JPG, PNG, WebP)<input type="file" name="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required/></label></TaskForm></div>
    <TaskForm label="Ajukan verifikasi" submit={async()=>{await api('/partner/applications/'+id+'/submit',send('POST',{}));reload();}}/></>}
    {admin&&choices[a.status]&&<div className="panel"><h3>Keputusan verifikasi</h3><TaskForm key={a.status} submit={async v=>{await api('/admin/verifications/'+id+'/decision',send('POST',{status:v.get('status'),...(v.get('reason')?{reason:v.get('reason')}:{})}));reload();}} label="Simpan keputusan">
      <label>Keputusan<select name="status">{choices[a.status].map(s=><option key={s} value={s}>{({under_review:'Mulai tinjauan',returned:'Kembalikan',rejected:'Tolak',approved:'Setujui',suspended:'Tangguhkan'} as Record<string,string>)[s]}</option>)}</select></label><label>Alasan (wajib untuk kembali, tolak, tangguhkan)<textarea name="reason" maxLength={1000}/></label></TaskForm></div>}</>;
  }}</Data>;
}
export function Destinations(){return <><p><Link className="button" href="/dashboard/destinasi/baru">Buat destinasi</Link></p><Listing<DestinationRow> path="/partner/destinations">{rows=><Table headers={['Nama','Status','Catatan','Tindakan']} rows={rows.map(d=>[d.name,<Status key="s" value={d.archived_at?'archived':d.status}/>,d.reason||'—',<Link key="l" href={'/dashboard/destinasi/'+d.id}>Buka destinasi</Link>])}/>}</Listing></>;}
function number(data:FormData,key:string){const value=String(data.get(key)||'').trim();return value?Number(value):null;}
function optional(data:FormData,key:string){return String(data.get(key)||'').trim()||null;}
function contentBody(data:FormData){
  const hours=days.flatMap((_,i)=>{
    const opens=String(data.get('opens'+i)||''),closes=String(data.get('closes'+i)||'');
    return opens||closes?[{day:i+1,opens,closes}]:[];
  });
  return {name:data.get('name'),description:data.get('description'),address:data.get('address'),region_id:data.get('region_id'),
    category_id:data.get('category_id'),price:number(data,'price'),latitude:number(data,'latitude'),longitude:number(data,'longitude'),
    maps_url:optional(data,'maps_url'),phone:optional(data,'phone'),whatsapp:optional(data,'whatsapp'),facilities:data.getAll('facilities'),hours};
}
export function ContentForm({row,id,reload}:{row?:Content;id?:string;reload?:()=>void}){
  return <Data<Master[]> path="/public/master/regions">{regions=><Data<Master[]> path="/public/master/categories">{categories=><Data<Master[]> path="/public/master/facilities">{facilities=><div className="panel"><h2>{id?'Sunting draf':'Destinasi baru'}</h2><TaskForm label="Simpan draf" submit={async data=>{
    const body={...contentBody(data),...(row?.status==='draft'?{expected_edit_revision:row.edit_revision}:{})};
    if(id){await api('/partner/destinations/'+id,send('PATCH',body));reload?.();return;}
    const created=await api<{id:string}>('/partner/destinations',send('POST',{...body,organization_id:data.get('organization_id')}));
    window.location.assign('/dashboard/destinasi/'+created.id);
  }}>
    {!id&&<Data<Organization[]> path="/partner/profile">{orgs=><label>Organisasi<select name="organization_id" required><option value="">Pilih organisasi</option>{orgs.filter(o=>o.kind==='pokdarwis'&&o.status==='approved').map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}</Data>}
    <div className="fields"><label>Nama destinasi<input name="name" required maxLength={120} defaultValue={row?.name}/></label><label>Alamat<input name="address" required maxLength={300} defaultValue={row?.address}/></label>
    <label className="field-wide">Deskripsi<textarea name="description" maxLength={10000} required defaultValue={row?.description}/></label>
    <label>Daerah<select name="region_id" required defaultValue={row?.region_id||''}><option value="">Pilih daerah</option>{regions.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
    <label>Kategori<select name="category_id" required defaultValue={row?.category_id||''}><option value="">Pilih kategori</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Tarif (Rp)<input name="price" type="number" min="0" max="2147483647" defaultValue={row?.price??''}/></label>
    <label>Google Maps (HTTPS)<input name="maps_url" type="url" defaultValue={row?.maps_url??''}/></label>
    <label>Lintang<input name="latitude" type="number" step="any" min="-90" max="90" defaultValue={row?.latitude??''}/></label><label>Bujur<input name="longitude" type="number" step="any" min="-180" max="180" defaultValue={row?.longitude??''}/></label>
    <label>Telepon (format +62)<input name="phone" type="tel" defaultValue={row?.phone??''}/></label><label>WhatsApp (format +62)<input name="whatsapp" type="tel" defaultValue={row?.whatsapp??''}/></label></div>
    <fieldset><legend>Fasilitas</legend>{facilities.map(f=><label className="checkbox" key={f.id}><input type="checkbox" name="facilities" value={f.id} defaultChecked={row?.facilities.includes(f.id)}/>{f.name}</label>)}</fieldset>
    <fieldset><legend>Jam terjadwal (WIB)</legend>{days.map((day,i)=>{const h=row?.hours.find(h=>h.day===i+1);return <div key={day} className="fields"><label>{day} buka<input type="time" name={'opens'+i} defaultValue={h?.opens}/></label><label>{day} tutup<input type="time" name={'closes'+i} defaultValue={h?.closes}/></label></div>;})}</fieldset>
  </TaskForm></div>}</Data>}</Data>}</Data>;
}
export function MediaPreview({id,media}:{id:string;media:Content['media'][number]}){
  const base='/v3/partner/destinations/'+id+'/media/'+media.id;
  if(!['pending_review','approved','rejected'].includes(media.state))return null;
  return media.mime==='video/mp4'?<video className="small-media" controls preload="metadata" aria-label={media.alt} src={base+'/file'} poster={base+'/thumbnail'}>{media.has_captions&&<track kind="captions" srcLang="id" label="Indonesia" src={base+'/captions'} default/>}</video>:<picture><img className="small-media" src={base+'/thumbnail'} alt={media.alt} loading="lazy"/></picture>;
}
const jakartaDateTime=(value:string|null)=>value?new Date(new Date(value).getTime()+7*3600000).toISOString().slice(0,16):'';
export function DestinationDetail({id,admin=false}:{id:string;admin?:boolean}){
  const [edit,setEdit]=useState(false);
  const [version,setVersion]=useState<string|null>(null);
  return <Data<Destination> path={'/partner/destinations/'+id}>{(d,reload)=>{
    const latest=d.latest,dest=d.destination;
    const draft=latest.status==='draft'&&!dest.archived_at;
    const refresh=()=>{setEdit(false);reload();};
    return <><Link href={admin?'/dashboard/konten/'+id:'/dashboard/destinasi'}>← Kembali</Link><article className="panel"><h2>{latest.name}</h2><p>Versi {latest.version} · <Status value={dest.archived_at?'archived':latest.status}/></p>{latest.reason&&<p className="notice">{latest.reason}</p>}
      <p className="preserve">{latest.description}</p><p>{latest.address} · {latest.price===null?'Tarif belum diisi':'Rp '+latest.price.toLocaleString('id-ID')}</p>{dest.published_version_id&&!dest.archived_at&&<Link href={'/destinasi/'+id}>Lihat versi publik <span className="external-arrow" aria-hidden="true"/></Link>}
      {!dest.archived_at&&latest.status!=='pending_review'&&<p><button className="button button-outline" onClick={()=>setEdit(!edit)}>{edit?'Tutup editor':draft?'Sunting draf':'Buat draf revisi'}</button></p>}</article>
      {edit&&<ContentForm row={latest} id={id} reload={refresh}/>}
      <section className="panel"><h3>Galeri versi {latest.version}</h3>{latest.media.length===0&&<p>Belum ada media.</p>}{latest.media.map(m=><article key={m.id} className="panel"><p>{m.alt} · <Status value={m.state}/> {m.cover&&' · Sampul'}</p><MediaPreview id={id} media={m}/>{m.failure&&<p role="alert">{m.failure}</p>}{draft&&<TaskForm label="Hapus dari draf" submit={async()=>{await api('/partner/destinations/'+id+'/media/'+m.id,{method:'DELETE'});reload();}}/>}</article>)}
        {draft&&<><button className="button button-outline" onClick={reload}>Perbarui status media</button><TaskForm label="Unggah media" submit={async data=>{
          const f=data.get('file') as File;
          const q=new URLSearchParams({alt:String(data.get('alt')),cover:String(data.has('cover'))});
          if(f.type==='video/mp4'&&data.get('captions'))q.set('captions',String(data.get('captions')));
          await api('/partner/destinations/'+id+'/media?'+q,{method:'POST',body:f,headers:{'Content-Type':f.type}});reload();
        }}><label>Foto atau video<input type="file" name="file" accept=".jpg,.jpeg,.png,.webp,.mp4" required/></label><label>Teks alternatif<input name="alt" required maxLength={300}/></label><label>Caption WebVTT (wajib untuk video)<textarea name="captions" maxLength={8000}/></label><label className="checkbox"><input name="cover" type="checkbox"/>Jadikan sampul</label></TaskForm></>}
      </section>
      {draft&&<div className="panel"><TaskForm label="Kirim untuk ditinjau" submit={async()=>{await api('/partner/destinations/'+id+'/submit',send('POST',{}));reload();}}/><details><summary>Batalkan draf</summary><TaskForm label="Konfirmasi pembatalan draf" submit={async()=>{await api('/partner/destinations/'+id+'/draft',{method:'DELETE'});refresh();}}/></details></div>}
      {dest.published_version_id&&!dest.archived_at&&<div className="panel"><h3>Status operasional</h3><TaskForm key={dest.operational_revision} label="Terbitkan status" submit={async v=>{
        const date=String(v.get('expected')||'');
        await api('/partner/destinations/'+id+'/status',send('PATCH',{status:v.get('status'),reason:optional(v,'reason'),expectedOpenAt:date?new Date(date+':00+07:00').toISOString():null,revision:dest.operational_revision}));reload();
      }}><label>Status<select name="status" defaultValue={dest.operational_status}><option value="open">Buka</option><option value="closed">Tutup sementara</option><option value="maintenance">Dalam perawatan</option></select></label><label>Alasan (wajib saat tutup atau perawatan)<textarea name="reason" defaultValue={dest.operational_reason||''} maxLength={500}/></label><label>Perkiraan buka (WIB)<input name="expected" type="datetime-local" defaultValue={jakartaDateTime(dest.expected_open_at)}/></label></TaskForm></div>}
      <h3>Riwayat revisi</h3><Table headers={['Versi','Status','Waktu','Catatan','Pratinjau']} rows={d.history.map(v=>[v.version,<Status key="s" value={v.status}/>,dateID(v.updated_at),v.reason||'—',<button className="link-button" key="p" onClick={()=>setVersion(v.id)}>Lihat versi {v.version}</button>])}/>
      {version&&<Data<Content> path={'/partner/destinations/'+id+'/versions/'+version} key={version}>{v=><article className="panel"><h3>Pratinjau versi {v.version} · {v.name}</h3><p className="preserve">{v.description}</p><p>{v.address}</p>{v.media.map(m=><MediaPreview key={m.id} id={id} media={m}/>)}<button className="link-button" onClick={()=>setVersion(null)}>Tutup pratinjau</button></article>}</Data>}
    </>;
  }}</Data>;
}
