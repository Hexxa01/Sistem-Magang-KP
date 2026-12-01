import {notFound} from 'next/navigation';
import Link from 'next/link';
import {publicData} from '../server';
import Account from './view';
const titles:Record<string,string>={masuk:'Masuk',daftar:'Daftar',reset:'Atur ulang kata sandi',verifikasi:'Verifikasi email',profil:'Profil',notifikasi:'Notifikasi',undangan:'Undangan mitra',faq:'Bantuan'};
export async function generateMetadata({params}:{params:Promise<{screen:string}>}){const {screen}=await params;return {title:titles[screen]||'Rancak Trip',robots:{index:screen==='faq',follow:true}};}
export default async function Page({params}:{params:Promise<{screen:string}>}){
  const {screen}=await params;
  if(!Object.hasOwn(titles,screen))notFound();
  if(screen==='faq'){
    const entries=await publicData<{id:string;question:string;answer:string}[]>('/master/faq').catch(()=>null);
    return <div className="shell page-section narrow"><Link href="/">← Beranda</Link><h1>Bantuan</h1>{entries===null?<p role="alert">FAQ tidak dapat dimuat. <a href="/faq">Coba lagi</a></p>:entries.length?entries.map(x=><details className="panel" key={x.id}><summary>{x.question}</summary><p>{x.answer}</p></details>):<p>Belum ada pertanyaan umum.</p>}</div>;
  }
  return <div className="shell page-section narrow"><Link href="/">← Beranda</Link><h1>{titles[screen]}</h1><Account screen={screen}/></div>;
}
