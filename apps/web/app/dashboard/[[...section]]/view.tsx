'use client';
import Link from 'next/link';
import {roles} from '../../[screen]/view';
import {ApplicationDetail,Applications,ContentForm,DestinationDetail,Destinations,Organization} from './partner';
import {AuditLog,ContentQueue,ContentReview,MasterData,Organizations,Reports,Users,VerificationQueue} from './admin';
import {Data,Status} from './shared';

const labels:Record<string,string>={'':'Ringkasan',pengajuan:'Pengajuan mitra',destinasi:'Destinasi saya',verifikasi:'Verifikasi mitra',konten:'Review konten',pengguna:'Pengguna',organisasi:'Organisasi',master:'Master data',laporan:'Laporan',audit:'Audit',koreksi:'Koreksi destinasi'};
const statistics:Record<string,string>={users:'Pengguna',partners:'Mitra disetujui',destinations:'Destinasi',published:'Destinasi terbit',views:'Tayangan',contact_clicks:'Klik kontak'};
export default function Dashboard({route}:{route:string[]}){
  const [section='',id]=route;
  return <div className="shell page-section"><Data<{role:string;name:string}> path="/auth/me">{user=>{
    const admin=user.role==='admin',pokdarwis=user.role==='pokdarwis';
    const navigation=admin?['','verifikasi','konten','pengguna','organisasi','master','laporan','audit']:['','pengajuan',...(pokdarwis?['destinasi']:[])];
    return <div className="dashboard"><aside><p className="eyebrow">{roles[user.role]}</p><nav aria-label="Dashboard">{navigation.map(key=><Link aria-current={key===section?'page':undefined} key={key} href={'/dashboard'+(key?'/'+key:'')}>{labels[key]}</Link>)}<Link href="/profil">Profil akun</Link><Link href="/notifikasi">Notifikasi</Link></nav></aside><div>
      <h1>{labels[section]||'Dashboard'}</h1>
      {!section&&<><p>Selamat datang, {user.name}.</p>{user.role==='tourist'?<p><Link href="/dashboard/pengajuan">Daftar atau lihat pengajuan mitra →</Link></p>:<Data<Record<string,number>> path="/analytics/summary">{data=><section aria-label="Statistik" className="metrics">{Object.entries(statistics).map(([k,label])=><div className="panel" key={k}><strong>{data[k].toLocaleString('id-ID')}</strong>{label}</div>)}</section>}</Data>}
        {!admin&&<Data<Organization[]> path="/partner/profile">{orgs=><><h2>Profil mitra</h2>{orgs.length?orgs.map(o=><div key={o.id} className="panel"><h3>{o.name}</h3><p>{roles[o.kind]} · <Status value={o.status}/></p></div>):<p>Belum ada profil mitra.</p>}</>}</Data>}</>}
      {section==='pengajuan'&&!admin&&(id?<ApplicationDetail key={id} id={id}/>:<Applications/>)}
      {section==='destinasi'&&pokdarwis&&(id==='baru'?<ContentForm/>:id?<DestinationDetail key={id} id={id}/>:<Destinations/>)}
      {section==='verifikasi'&&admin&&(id?<ApplicationDetail key={id} id={id} admin/>:<VerificationQueue/>)}
      {section==='konten'&&admin&&(id?<ContentReview key={id} id={id}/>:<ContentQueue/>)}
      {section==='koreksi'&&admin&&id&&<DestinationDetail key={id} id={id} admin/>}
      {section==='pengguna'&&admin&&<Users/>}{section==='organisasi'&&admin&&<Organizations/>}{section==='master'&&admin&&<MasterData/>}{section==='laporan'&&admin&&<Reports/>}{section==='audit'&&admin&&<AuditLog/>}
      {section&&!navigation.includes(section)&&!(admin&&section==='koreksi')&&<p>Halaman tidak tersedia untuk peran ini. <Link href="/dashboard">Kembali ke ringkasan</Link></p>}
    </div></div>;
  }}</Data><p><Link href="/masuk">Masuk dengan akun lain</Link></p></div>;
}
