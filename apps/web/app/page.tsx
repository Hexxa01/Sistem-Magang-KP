import Link from 'next/link';
import {DestinationCard} from './cards';
import {publicData} from './server';
import type {Item,Master,Page} from './client';

const icons:Record<string,string>={Alam:'mountain',Budaya:'diamond',Kuliner:'bowl',Bahari:'waves',Sejarah:'house'};
export default async function Home(){
  const [destinations,categories,regions,banners]=await Promise.allSettled([
    publicData<Page<Item & {recommendation_reason:string}>>('/recommendations?limit=6'),publicData<Master[]>('/master/categories'),
    publicData<Master[]>('/master/regions'),publicData<{id:string;title:string;body:string}[]>('/master/banners')
  ]);
  const items=destinations.status==='fulfilled'?destinations.value.items:[];
  return <>
    <section className="hero"><div className="shell hero-content"><div className="hero-copy">
      <p className="eyebrow hero-label"><span></span> PARIWISATA SUMATERA BARAT</p>
      <h1>Jelajahi Rancaknyo<br/><em>Sumatera Barat.</em></h1>
      <p>Dari lembah yang hijau hingga pesisir yang tenang, temukan tempat yang ingin kamu kunjungi berikutnya.</p>
      <form action="/eksplorasi" className="hero-search"><label className="search-input"><span aria-hidden="true">⌕</span><input aria-label="Cari destinasi" name="q" placeholder="Cari nama destinasi atau daerah"/></label>
        {regions.status==='fulfilled'&&regions.value.length>0&&<select name="region" aria-label="Kabupaten atau kota"><option value="">Semua daerah</option>{regions.value.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select>}
        <button className="button" type="submit">Cari destinasi</button></form>
      </div></div><span className="hero-credit">Ilustrasi lanskap Minangkabau</span></section>
    <section className="shell home-section"><p className="eyebrow">PILIH PENGALAMAN</p><h2>Apa yang ingin kamu jelajahi?</h2>
      {categories.status==='fulfilled'&&categories.value.length>0?<div className="category-grid">{categories.value.map(c=><Link key={c.id} href={'/eksplorasi?category='+c.id} className="category"><span className={'category-icon '+(icons[c.name]||'diamond')} aria-hidden="true"/>{c.name}<span className="external-arrow" aria-hidden="true"/></Link>)}</div>:<p><Link href="/eksplorasi">Lihat semua destinasi</Link></p>}
    </section>
    <section className="shell home-section picks"><div className="section-title"><div><p className="eyebrow">JELAJAH SUMBAR</p><h2>Destinasi pilihan</h2></div><Link className="button button-outline" href="/eksplorasi">Lihat semua destinasi <span className="external-arrow" aria-hidden="true"/></Link></div>
      {items.some(i=>i.demo)&&<p className="muted">Destinasi berlabel DEMO menampilkan data contoh. Periksa informasi resmi sebelum berkunjung.</p>}
      {items.length?<div className="cards">{items.map(item=><DestinationCard key={item.id} item={item}/>)}</div>:
      <p role="status">{destinations.status==='rejected'?'Destinasi belum dapat dimuat. ':'Belum ada destinasi terbit. '}<Link href="/eksplorasi">Buka eksplorasi</Link></p>}
    </section>
    {banners.status==='fulfilled'&&banners.value.map(b=><section className="shell home-section" key={b.id}><div className="panel"><h2>{b.title}</h2><p>{b.body}</p></div></section>)}
  </>;
}
