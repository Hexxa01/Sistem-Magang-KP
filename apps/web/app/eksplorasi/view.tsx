'use client';
import {useCallback,useEffect,useState} from 'react';
import {useRouter,useSearchParams} from 'next/navigation';
import {api,errorMessage,type Item,type Master,type Page} from '../client';
import {DestinationCard} from '../cards';
import MapView from '../map';

export default function Explore(){
  const params=useSearchParams(),router=useRouter();
  const [masters,setMasters]=useState<Master[][]|null>(null);
  const [masterError,setMasterError]=useState(false);
  const [masterAttempt,setMasterAttempt]=useState(0);
  const [result,setResult]=useState<Page<Item>|null>(null);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  const [attempt,setAttempt]=useState(0);
  const [map,setMap]=useState(false);
  const [selected,setSelected]=useState('');
  const query=params.toString();
  useEffect(()=>{
    let active=true;
    Promise.all(['regions','categories','facilities'].map(r=>api<Master[]>('/public/master/'+r)))
      .then(value=>{if(active){setMasters(value);setMasterError(false);}})
      .catch(()=>{if(active)setMasterError(true);});
    return ()=>{active=false;};
  },[masterAttempt]);
  useEffect(()=>{
    let active=true;
    api<Page<Item>>('/public/destinations?'+query).then(value=>{if(active){setResult(value);setError('');}}).catch(err=>{if(active)setError(errorMessage(err));}).finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[query,attempt]);
  function navigate(value:URLSearchParams){setLoading(true);setSelected('');router.push('/eksplorasi?'+value.toString());}
  function page(change:number){const next=new URLSearchParams(query);next.set('page',String((result?.page||1)+change));navigate(next);}
  const select=useCallback((id:string)=>{setSelected(id);document.getElementById('card-'+id)?.scrollIntoView({block:'nearest'});},[]);
  return <div className="shell page-section"><p className="eyebrow">PARIWISATA SUMATERA BARAT</p><h1>Eksplorasi destinasi</h1>
    <form key={query} className="panel filters" onSubmit={event=>{event.preventDefault();const next=new URLSearchParams();for(const [k,v] of new FormData(event.currentTarget))if(String(v).trim())next.set(k,String(v));if(!masters)for(const key of ['region','category','facility']){const retained=params.get(key);if(retained)next.set(key,retained);}if(next.toString()!==query)navigate(next);}}>
      <label>Cari destinasi<input name="q" defaultValue={params.get('q')||''} placeholder="Nama, daerah, atau kata kunci"/></label>
      {['region','category','facility'].map((id,i)=><label key={id}>{['Daerah','Kategori','Fasilitas'][i]}<select key={masters?'ready':'loading'} disabled={!masters} name={id} defaultValue={params.get(id)||''}><option value="">Semua</option>{masters?.[i].map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>)}
      <label>Tarif maksimum (Rp)<input name="maxPrice" type="number" min="0" defaultValue={params.get('maxPrice')||''}/></label>
      <label>Urutan<select name="sort" defaultValue={params.get('sort')||''}><option value="">Nama</option><option value="price">Tarif termurah</option><option value="recent">Terbaru</option></select></label>
      <button className="button">Terapkan filter</button>
      {query&&<button type="button" className="button button-outline" onClick={()=>navigate(new URLSearchParams())}>Hapus filter</button>}
    </form>
    {masterError&&<p role="alert">Pilihan filter belum dapat dimuat. <button type="button" className="link-button" onClick={()=>setMasterAttempt(n=>n+1)}>Muat ulang pilihan filter</button></p>}
    <div className="toolbar"><span role="status">{loading?'Memuat destinasi…':result&&!error?`${result.items.length} destinasi di halaman ini`:''}</span><button className="button button-outline" type="button" aria-pressed={map} onClick={()=>setMap(!map)}>{map?'Sembunyikan peta':'Tampilkan peta'}</button></div>
    {error?<p role="alert">{error} <button className="link-button" onClick={()=>{setLoading(true);setAttempt(attempt+1);}}>Coba lagi</button></p>:!loading&&result&&<>
      {map&&<MapView items={result.items} selected={selected} onSelect={select}/>}
      {result.items.length===0?<p className="panel">Tidak ada destinasi untuk filter ini.</p>:<div className="cards">{result.items.map(item=><div key={item.id} id={'card-'+item.id} className={selected===item.id?'selected-card':''}><DestinationCard item={item}/>{map&&item.latitude!==null&&item.longitude!==null&&<button className="link-button" aria-pressed={selected===item.id} onClick={()=>{setSelected(item.id);document.querySelector('.map-wrap')?.scrollIntoView({block:'nearest'});}}>Sorot pin {item.name}</button>}</div>)}</div>}
      <div className="toolbar"><button className="button button-outline" disabled={result.page===1} onClick={()=>page(-1)}>Sebelumnya</button><span>Halaman {result.page}</span><button className="button button-outline" disabled={!result.hasNext} onClick={()=>page(1)}>Berikutnya</button></div>
    </>}
  </div>;
}
