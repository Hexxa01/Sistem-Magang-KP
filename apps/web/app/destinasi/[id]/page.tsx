import Link from 'next/link';
import {notFound} from 'next/navigation';
import {cache} from 'react';
import {publicData} from '../../server';
import {dateID,formatIDR,statuses,type Detail} from '../../client';
import {Illustration} from '../../cards';
import {Interactions,DetailMap} from './view';

const get=cache((id:string)=>publicData<Detail>('/destinations/'+encodeURIComponent(id)));
export async function generateMetadata({params}:{params:Promise<{id:string}>}){
  try{const d=await get((await params).id);return {title:d.name,description:d.description.slice(0,155),robots:d.demo?{index:false,follow:true}:undefined};}
  catch{return {title:'Destinasi'};}
}
export default async function Page({params}:{params:Promise<{id:string}>}){
  let d:Detail;
  try{d=await get((await params).id);}catch(error){if(error instanceof Error&&['404','422'].includes(error.message))notFound();throw error;}
  return <div className="shell page-section"><Link href="/eksplorasi">← Eksplorasi</Link>
    <p className="eyebrow detail-category">{d.region} · {d.category}</p><h1>{d.name}</h1>
    {d.demo&&<p className="notice" role="note">DEMO · Entri contoh dengan informasi yang belum diverifikasi.</p>}
    <div className="gallery">{d.media.length?d.media.map(m=>m.mime==='video/mp4'?<video key={m.id} controls preload="metadata" aria-label={m.alt} poster={'/v3/public/media/'+m.id+'/thumbnail'} src={'/v3/public/media/'+m.id+'/file'}>{m.has_captions&&<track kind="captions" srcLang="id" label="Indonesia" src={'/v3/public/media/'+m.id+'/captions'} default/>}</video>:<picture key={m.id}><img src={'/v3/public/media/'+m.id+'/file'} alt={m.alt} loading="lazy"/></picture>):<Illustration/>}</div>
    <div className="detail-grid"><div><h2>Tentang destinasi</h2><p className="preserve">{d.description}</p><h2>Fasilitas</h2>{d.facilities.length?<ul className="chips">{d.facilities.map(f=><li key={f}>{f}</li>)}</ul>:<p>Informasi fasilitas belum tersedia.</p>}
      <h2>Lokasi</h2><p>{d.address}</p><DetailMap item={d}/>{d.maps_url&&<p><a href={d.maps_url} rel="noopener noreferrer" target="_blank">Buka Google Maps <span className="external-arrow" aria-hidden="true"/></a></p>}
    </div><div className="panel">
      <h2>Informasi kunjungan</h2>
      {!d.operational_status||!d.status_updated_at?<p>Status operasional belum diverifikasi.</p>:<><span className={'status '+d.operational_status}>{statuses[d.operational_status]}</span><p>Diperbarui {dateID(d.status_updated_at)}</p>{d.operational_reason&&<p>{d.operational_reason}</p>}{d.expected_open_at&&<p>Perkiraan buka {dateID(d.expected_open_at)}</p>}</>}
      <h3>Jam terjadwal</h3>{d.hours.length?<ul>{d.hours.map(h=><li key={h.day}>{['Senin','Selasa','Rabu','Kamis','Jumat','Sabtu','Minggu'][h.day-1]} · {h.opens.slice(0,5)}–{h.closes.slice(0,5)} WIB</li>)}</ul>:<p>Jadwal belum tersedia.</p>}
      <h3>Tarif</h3><p>{d.price===null?'Tarif belum tersedia':formatIDR(d.price)}</p>
      <p className="muted">Tarif, status, dan kontak bersifat informatif. Pembaruan dan layanan dikonfirmasi langsung ke pengelola.</p>
      <Interactions id={d.id} phone={d.phone} whatsapp={d.whatsapp}/>
    </div></div>
  </div>;
}
