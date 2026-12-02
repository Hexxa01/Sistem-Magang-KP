'use client';
import Link from 'next/link';
import {useEffect,useState,type FormEvent,type ReactNode} from 'react';
import {api,ApiError,dateID,errorMessage,send,type Page} from '../client';

type User={name:string;email:string;role:string;roles:string[];session_id:string};
type Session={id:string;role:string;current:boolean;expires_at:string};
type Message={id:string;message:string;created_at:string;read_at:string|null};
export const roles:Record<string,string>={tourist:'Wisatawan',pokdarwis:'Pokdarwis',umkm:'UMKM',guide:'Pemandu wisata',admin:'Super Admin'};
export function TaskForm({children,submit,label='Simpan',done='Perubahan tersimpan.',className='stack'}:{children?:ReactNode;submit:(data:FormData)=>Promise<unknown>;label?:string;done?:string;className?:string}){
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function run(e:FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setNotice('');setError('');
    try {await submit(new FormData(e.currentTarget));setNotice(done);}
    catch(e){setError(errorMessage(e));}
    finally{setBusy(false);}
  }
  return <form className={className} onSubmit={run}>{children}<button className="button" disabled={busy}>{busy?'Memproses…':label}</button>{notice&&<p role="status" className="notice">{notice}</p>}{error&&<p role="alert" className="error">{error}</p>}</form>;
}
const credentials=<><label>Email<input type="email" name="email" autoComplete="email" required/></label><label>Kata sandi<input type="password" name="password" required minLength={12} maxLength={128}/></label></>;
const post=(path:string,data:unknown)=>api(path,send('POST',data));
export default function Account({screen}:{screen:string}){
  const [adminLogin,setAdminLogin]=useState(false);
  const [authLink,setAuthLink]=useState<{screen:string;value:string}|null>(null);
  const token=authLink?.screen===screen?authLink.value:null;
  useEffect(()=>{
    const readToken=()=>{
      const value=new URLSearchParams(window.location.hash.slice(1)).get('token');
      if(!value)return;
      setAuthLink({screen,value});
      window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);
    };
    readToken();
    window.addEventListener('hashchange',readToken);
    return ()=>window.removeEventListener('hashchange',readToken);
  },[screen]);
  const [user,setUser]=useState<User|null>(null);
  const [sessions,setSessions]=useState<Session[]>([]);
  const [messages,setMessages]=useState<(Page<Message>&{unread:number})|null>(null);
  const [page,setPage]=useState(1);
  const [load,setLoad]=useState(0);
  const [error,setError]=useState('');
  const [pending,setPending]=useState(true);
  useEffect(()=>{
    if(!['profil','notifikasi','undangan'].includes(screen))return;
    let active=true;
    async function loadData(){
      try {
        const current=await api<User>('/auth/me');
        if(active){setUser(current);setError('');}
        if(screen==='profil'){const data=await api<Session[]>('/auth/sessions');if(active)setSessions(data);}
        if(screen==='notifikasi'){const data=await api<Page<Message>&{unread:number}>('/notifications?page='+page);if(active)setMessages(data);}
      }catch(e){if(active)setError(e instanceof ApiError&&e.status===401?'login':errorMessage(e));}
      finally{if(active)setPending(false);}
    }
    void loadData();return ()=>{active=false;};
  },[screen,load,page]);
  const panel=(content:ReactNode)=><div className="panel account-panel">{content}</div>;
  if(screen==='masuk')return panel(<><TaskForm label="Masuk" submit={async v=>{const data=Object.fromEntries(v);await post('/auth/login',{...data,role:adminLogin?'admin':'tourist'});window.location.assign('/profil');}}>{credentials}<label><input type="checkbox" checked={adminLogin} onChange={e=>setAdminLogin(e.target.checked)}/> Masuk sebagai Super Admin</label>{adminLogin&&<label>Kode autentikator (Super Admin)<input name="code" inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" required/></label>}</TaskForm><p><Link href="/daftar">Buat akun</Link> · <Link href="/reset">Lupa kata sandi</Link> · <Link href="/verifikasi">Verifikasi email</Link></p></>);
  if(screen==='daftar')return panel(<><TaskForm label="Daftar" done="Buka kotak masuk untuk verifikasi email." submit={v=>post('/auth/register',{...Object.fromEntries(v),...(token?{invitation:token}:{})})}><label>Nama<input name="name" required maxLength={100} autoComplete="name"/></label>{credentials}<p className="muted">Gunakan minimal 12 karakter.</p></TaskForm><p><Link href="/masuk">Sudah punya akun? Masuk</Link></p></>);
  if(screen==='reset')return panel(token?<><TaskForm label="Atur ulang" done="Kata sandi diperbarui." submit={v=>post('/auth/reset',{token,password:v.get('password')})}><label>Kata sandi baru<input name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" required/></label></TaskForm><p><Link href="/masuk">Masuk</Link></p></>:<TaskForm label="Kirim tautan reset" done="Jika akun terdaftar, tautan akan dikirim." submit={v=>post('/auth/reset/request',{email:v.get('email')})}><label>Email<input name="email" type="email" required/></label></TaskForm>);
  if(screen==='verifikasi')return panel(token?<><TaskForm label="Verifikasi email" done="Email terverifikasi." submit={()=>post('/auth/verify',{token})}/><p><Link href="/masuk">Masuk</Link></p></>:<TaskForm label="Kirim ulang email" done="Jika akun perlu diverifikasi, tautan akan dikirim." submit={v=>post('/auth/verify/resend',{email:v.get('email')})}><label>Email<input name="email" type="email" required/></label></TaskForm>);
  if(pending)return <p role="status">Memuat akun…</p>;
  if(screen==='undangan'&&!token)return <p role="alert">Tautan undangan tidak lengkap.</p>;
  if(error==='login')return panel(<><p>Masuk untuk melanjutkan.</p><Link className="button" href="/masuk">Masuk</Link>{screen==='undangan'&&<p><Link href={'/daftar#token='+encodeURIComponent(token!)}>Daftar dengan undangan</Link></p>}{screen==='undangan'&&<p>Saat sudah masuk, buka kembali tautan undangan dari email.</p>}</>);
  if(error)return <p role="alert">{error} <button className="link-button" onClick={()=>setLoad(load+1)}>Coba lagi</button></p>;
  if(screen==='undangan')return panel(<><TaskForm label="Terima undangan" done="Undangan diterima. Lengkapi pengajuan di dashboard." submit={()=>post('/partner/invitations/accept',{token})}/><p><Link href="/dashboard">Buka dashboard</Link></p></>);
  if(screen==='notifikasi')return <><p>{messages?.unread??0} belum dibaca</p>{messages?.items.length?messages.items.map(m=><article className="panel" key={m.id}><p>{m.message}</p><small>{dateID(m.created_at)}</small>{!m.read_at&&<TaskForm label="Tandai dibaca" submit={async()=>{await api('/notifications/'+m.id,send('PATCH',{}));setLoad(load+1);}}/>}</article>):<p>Belum ada notifikasi.</p>}<div className="toolbar"><button className="button button-outline" disabled={page===1} onClick={()=>setPage(page-1)}>Sebelumnya</button><button className="button button-outline" disabled={!messages?.hasNext} onClick={()=>setPage(page+1)}>Berikutnya</button></div></>;
  if(!user)return null;
  return <div className="stack"><div className="panel"><h2>{user.name}</h2><p>{user.email} · {roles[user.role]}</p><div className="actions"><Link className="button" href="/dashboard">Dashboard</Link><Link className="button button-outline" href="/notifikasi">Notifikasi</Link></div></div>
    <div className="panel"><h2>Profil akun</h2><TaskForm key={user.name} submit={async v=>{await api('/auth/me',send('PATCH',{name:v.get('name')}));setLoad(load+1);}}><label>Nama<input name="name" required maxLength={100} defaultValue={user.name}/></label></TaskForm></div>
    {user.roles.length>1&&<div className="panel"><h2>Ganti peran</h2><TaskForm label="Aktifkan peran" submit={async v=>{await post('/auth/role',{role:v.get('role'),...(v.get('code')?{code:v.get('code')}:{})});setLoad(load+1);}}><label>Peran<select name="role" defaultValue={user.role}>{user.roles.map(r=><option key={r} value={r}>{roles[r]}</option>)}</select></label>{user.roles.includes('admin')&&<label>Kode autentikator<input name="code" inputMode="numeric" pattern="[0-9]{6}"/></label>}</TaskForm></div>}
    <section className="panel"><h2>Sesi aktif</h2>{sessions.map(s=><div className="toolbar" key={s.id}><span>{roles[s.role]} · {s.current?'perangkat ini':dateID(s.expires_at)}</span><TaskForm label="Cabut sesi" submit={async()=>{await api('/auth/sessions/'+s.id,{method:'DELETE'});if(s.current)window.location.assign('/masuk');else setLoad(load+1);}}/></div>)}</section>
    <TaskForm label="Keluar" submit={async()=>{await post('/auth/logout',{});window.location.assign('/masuk');}}/>
  </div>;
}
