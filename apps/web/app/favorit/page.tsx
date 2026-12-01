'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {api,errorMessage,type Item,type Page} from '../client';
import {DestinationCard} from '../cards';

export default function Favorites(){
  const [page,setPage]=useState(1);
  const [revision,reload]=useState(0);
  const [result,setResult]=useState<Page<Item>|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let current=true;
    setResult(null);
    setError('');
    api<Page<Item>>('/favorites?page='+page).then(data=>{
      if(!current)return;
      if(page>1&&!data.items.length)setPage(page-1);
      else setResult(data);
    }).catch(e=>{if(current)setError(errorMessage(e));});
    return ()=>{current=false;};
  },[page,revision]);
  async function remove(item:Item){
    if(!window.confirm('Hapus '+item.name+' dari favorit?'))return;
    setBusy(true);
    try{await api('/favorites/'+item.id,{method:'DELETE'});reload(v=>v+1);}
    catch(e){setError(errorMessage(e));}finally{setBusy(false);}
  }
  return <section className="shell page-section"><h1>Favorit saya</h1>
    {error&&<div role="alert">{error} <Link href="/masuk">Masuk</Link> · <button onClick={()=>reload(v=>v+1)}>Coba lagi</button></div>}
    {!result&&!error&&<p role="status">Memuat favorit…</p>}
    {result&&!result.items.length&&<p>Belum ada destinasi tersimpan. <Link href="/eksplorasi">Jelajahi destinasi</Link></p>}
    {result&&<div className="card-grid">{result.items.map(item=><div key={item.id}><DestinationCard item={item}/><button className="button button-outline" disabled={busy} onClick={()=>remove(item)}>Hapus dari favorit</button></div>)}</div>}
    {result&&(page>1||result.hasNext)&&<nav aria-label="Halaman favorit"><button disabled={page===1} onClick={()=>setPage(page-1)}>Sebelumnya</button> Halaman {page} <button disabled={!result.hasNext} onClick={()=>setPage(page+1)}>Berikutnya</button></nav>}
  </section>;
}
