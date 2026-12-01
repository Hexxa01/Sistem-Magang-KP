'use client';
import Link from 'next/link';
import {useState} from 'react';
import {TaskForm,roles} from '../../[screen]/view';
import {api,dateID,send,statuses,type Master} from '../../client';
import {Data,Listing,Status,Table,values} from './shared';
import {Application,Destination,MediaPreview,Organization,partnerChoices} from './partner';

function StateFilter({options}:{options:string[]}){return <label>Status<select name="status"><option value="">Semua</option>{options.map(s=><option key={s} value={s}>{statuses[s]||s}</option>)}</select></label>;}
export function VerificationQueue(){
  return <><div className="panel"><h2>Undang mitra</h2><TaskForm label="Kirim undangan" submit={v=>api('/admin/invitations',send('POST',values(v)))}><label>Email<input name="email" type="email" required/></label><label>Jenis mitra<select name="kind">{partnerChoices}</select></label></TaskForm></div>
    <Listing<Application> path="/admin/verifications" filters={<StateFilter options={['submitted','under_review','returned','approved','rejected','suspended','draft']}/>}>{rows=><Table headers={['Mitra','Jenis','Status','Diperbarui','Tindakan']} rows={rows.map(a=>[a.name,roles[a.kind],<Status key="s" value={a.status}/>,dateID(a.updated_at),<Link key="l" href={'/dashboard/verifikasi/'+a.id}>Tinjau</Link>])}/>}</Listing></>;
}
type ContentRow={id:string;name:string;organization:string;version:number;status:string;archived_at:string|null};
export function ContentQueue(){return <Listing<ContentRow> path="/admin/content" search filters={<><StateFilter options={['pending_review','published','draft','returned','rejected']}/><label>Arsip<select name="archived"><option value="false">Aktif</option><option value="true">Diarsipkan</option></select></label></>}>{rows=><Table headers={['Destinasi','Organisasi','Versi','Status','Tindakan']} rows={rows.map(r=>[r.name,r.organization,r.version,<Status key="s" value={r.archived_at?'archived':r.status}/>,<Link key="l" href={'/dashboard/konten/'+r.id}>Tinjau</Link>])}/>}</Listing>;}
const compared={name:'Nama',description:'Deskripsi',address:'Alamat',region_id:'Daerah',category_id:'Kategori',price:'Tarif',latitude:'Lintang',longitude:'Bujur',maps_url:'Google Maps',phone:'Telepon',whatsapp:'WhatsApp',facilities:'Fasilitas',hours:'Jam terjadwal',media:'Media'} as const;
export function ContentReview({id}:{id:string}){
  return <Data<Destination> path={'/admin/content/'+id}>{(d,reload)=>{
    const {latest,published,destination}=d;
    const pending=latest.media.filter(m=>m.state==='pending_review');
    const show=(value:unknown)=>(value===null||value===undefined)?'—':typeof value==='object'?JSON.stringify(value):String(value);
    return <><Link href="/dashboard/konten">← Antrean konten</Link><div className="panel"><h2>{latest.name}</h2><p>Versi {latest.version} · <Status value={destination.archived_at?'archived':latest.status}/></p>{latest.reason&&<p>{latest.reason}</p>}<p className="preserve">{latest.description}</p><p>{latest.address}</p>
      <div className="actions">{published&&!destination.archived_at&&<Link href={'/destinasi/'+id}>Versi publik <span className="external-arrow" aria-hidden="true"/></Link>}{!destination.archived_at&&<Link href={'/dashboard/koreksi/'+id}>Buka editor dan status</Link>}</div>
      </div><h3>Perubahan konten</h3><Table headers={['Kolom','Terbit','Usulan']} rows={(Object.keys(compared) as (keyof typeof compared)[]).filter(k=>JSON.stringify(published?.[k])!==JSON.stringify(latest[k])).map(k=>[compared[k],<span className="break" key="old">{show(published?.[k])}</span>,<span className="break" key="new">{show(latest[k])}</span>])}/>
    <h3>Pratinjau media</h3>{latest.media.length?latest.media.map(m=><article key={m.id} className="panel"><p>{m.alt} · <Status value={m.state}/></p><MediaPreview id={id} media={m}/></article>):<p>Belum ada media.</p>}
    {latest.status==='pending_review'&&!destination.archived_at&&<div className="panel"><TaskForm label="Simpan keputusan" submit={async v=>{
      const status=v.get('status');
      await api('/admin/content/'+id+'/decision',send('POST',{status,version_id:latest.id,...(v.get('reason')?{reason:v.get('reason')}:{}) ,media:status==='published'?pending.map(m=>({id:m.id,approve:v.get(m.id)==='approve'})):[]}));reload();
    }}><label>Keputusan<select name="status"><option value="published">Terbitkan</option><option value="returned">Kembalikan</option><option value="rejected">Tolak</option></select></label>
    <label>Alasan (wajib untuk kembali atau tolak)<textarea name="reason" maxLength={1000}/></label>{pending.map(m=><label key={m.id}>Keputusan media · {m.alt}<select name={m.id}><option value="reject">Jangan terbitkan</option><option value="approve">Setujui</option></select></label>)}</TaskForm></div>}
    {!destination.archived_at&&<div className="panel"><TaskForm label="Arsipkan destinasi" done="Destinasi diarsipkan." submit={async v=>{await api('/admin/content/'+id+'/archive',send('POST',values(v)));reload();}}><label>Alasan pengarsipan<textarea name="reason" required maxLength={1000}/></label></TaskForm></div>}</>;
  }}</Data>;
}
type AccountRow={id:string;name:string;email:string;roles:string[];suspended_at:string|null;verified_at:string|null};
export function Users(){
  const [active,setActive]=useState('');
  return <Listing<AccountRow> path="/admin/users" search>{(rows,reload)=><><Table headers={['Nama','Email','Peran','Status','Tindakan']} rows={rows.map(u=>[u.name,u.email,u.roles.map(r=>roles[r]).join(', '),u.suspended_at?'Ditangguhkan':u.verified_at?'Aktif':'Belum verifikasi',u.roles.includes('admin')?'Dikelola lewat CLI':<button key="edit" className="link-button" onClick={()=>setActive(active===u.id?'':u.id)}>Kelola akun</button>])}/>
  {rows.filter(u=>u.id===active).map(u=><div className="panel" key={u.id}><h3>{u.name}</h3><TaskForm label="Simpan perubahan akun" submit={async v=>{
    const action=v.get('action'),reason=v.get('reason');const body=action==='suspend'||action==='activate'?{suspended:action==='suspend',reason}:{role:v.get('role'),enabled:action==='enable',reason};
    await api('/admin/users/'+u.id,send('PATCH',body));reload();
  }}><label>Tindakan<select name="action">{u.suspended_at?<option value="activate">Aktifkan akun</option>:<option value="suspend">Tangguhkan akun</option>}<option value="enable">Aktifkan peran mitra</option><option value="disable">Cabut peran mitra</option></select></label><label>Peran mitra<select name="role">{partnerChoices}</select></label><label>Alasan<textarea name="reason" required maxLength={500}/></label></TaskForm></div>)}</>}</Listing>;
}
export function Organizations(){return <Listing<Organization&{verification_id:string;destinations:number}> path="/admin/organizations" search>{rows=><Table headers={['Organisasi','Jenis','Status','Destinasi','Tindakan']} rows={rows.map(o=>[o.name,roles[o.kind],<Status key="s" value={o.status}/>,o.destinations,<Link key="l" href={'/dashboard/verifikasi/'+o.verification_id}>Buka verifikasi</Link>])}/>}</Listing>;}
type Row={id:string;name?:string;parent_id?:string|null;question?:string;answer?:string;title?:string;body?:string;visible?:boolean};
const resources={regions:'Wilayah',categories:'Kategori',facilities:'Fasilitas',faq:'FAQ',banners:'Banner'};
type Resource=keyof typeof resources;
export function MasterData(){
  const [resource,setResource]=useState<Resource>('regions');
  const [active,setActive]=useState('');
  return <><label>Master data<select value={resource} onChange={e=>{setResource(e.target.value as Resource);setActive('');}}>{Object.entries(resources).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
  <Data<Row[]> key={resource} path={'/admin/master/'+resource}>{(rows,reload)=>{
    const row=rows.find(r=>r.id===active);
    const editorial=resource==='faq'||resource==='banners';
    const fields=resource==='faq'?[['question','Pertanyaan'],['answer','Jawaban']]:resource==='banners'?[['title','Judul'],['body','Isi']]:[['name','Nama']];
    return <><Table headers={[resources[resource],'Keterangan','Tindakan']} rows={rows.map(r=>[r.name||r.question||r.title,editorial?(r.visible?'Tampil':'Disembunyikan'):r.parent_id?rows.find(p=>p.id===r.parent_id)?.name:'—',<button className="link-button" key="edit" onClick={()=>setActive(r.id)}>Sunting</button>])}/>
      <div className="panel"><h3>{row?'Sunting':'Tambah'} {resources[resource]}</h3>{row&&<button className="link-button" onClick={()=>setActive('')}>Kembali ke form tambah</button>}
      <TaskForm key={resource+active} submit={async v=>{
        const body=values(v) as Record<string,unknown>;
        if(resource==='regions')body.parent_id=body.parent_id||null;
        if(editorial)body.visible=v.has('visible');
        await api('/admin/master/'+resource+(row?'/'+row.id:''),send(row?'PATCH':'POST',body));setActive('');reload();
      }}>{fields.map(([key,label])=><label key={key}>{label}{['answer','body'].includes(key)?<textarea name={key} required defaultValue={row?.[key as 'answer'|'body']}/>:<input name={key} required defaultValue={row?.[key as 'name'|'title'|'question']}/>}</label>)}
        {resource==='regions'&&<label>Induk<select name="parent_id" defaultValue={row?.parent_id||''}><option value="">Tanpa induk</option>{(rows as Master[]).filter(r=>r.id!==active).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>}
        {editorial&&<label className="checkbox"><input type="checkbox" name="visible" defaultChecked={row?.visible??true}/>Tampilkan di web publik</label>}</TaskForm>
      {row&&<TaskForm label="Hapus data" submit={async()=>{await api('/admin/master/'+resource+'/'+row.id,{method:'DELETE'});setActive('');reload();}}/>}</div></>;
  }}</Data></>;
}
type Report={id:string;message:string;destination:string|null;status:string;resolution:string|null;created_at:string};
export function Reports(){return <Listing<Report> path="/admin/reports" filters={<StateFilter options={['open','resolved','dismissed']}/>}>{(rows,reload)=>rows.length?rows.map(r=><article className="panel" key={r.id}><h3>{r.destination||'Destinasi'}</h3><p><Status value={r.status}/> · {dateID(r.created_at)}</p><p className="preserve">{r.message}</p>{r.resolution&&<p>{r.resolution}</p>}{r.status==='open'&&<TaskForm label="Simpan penanganan" submit={async v=>{await api('/admin/reports/'+r.id,send('PATCH',values(v)));reload();}}><label>Status<select name="status"><option value="resolved">Selesai</option><option value="dismissed">Tutup tanpa tindakan</option></select></label><label>Catatan penanganan<textarea name="resolution" required maxLength={1000}/></label></TaskForm>}</article>):<p>Belum ada laporan.</p>}</Listing>;}
type Audit={id:string;actor:string;action:string;resource_id:string;created_at:string;detail:Record<string,unknown>};
export function AuditLog(){return <Listing<Audit> path="/admin/audit" search>{rows=><Table headers={['Waktu','Tindakan','Pelaku','Sumber daya','Catatan']} rows={rows.map(a=>[dateID(a.created_at),a.action,<span key="actor" className="break">{a.actor}</span>,<span key="target" className="break">{a.resource_id}</span>,<span key="detail" className="break">{JSON.stringify(a.detail)}</span>])}/>}</Listing>;}
