'use client';
import {useEffect,useRef,useState} from 'react';
import {api,errorMessage,send,type Item} from '../../client';
import MapView from '../../map';
export function DetailMap({item}:{item:Item}){return item.latitude!==null?<MapView items={[item]}/>:<p className="muted">Koordinat belum tersedia.</p>;}
export function Interactions({id,phone,whatsapp}:{id:string;phone:string|null;whatsapp:string|null}){
  const viewed=useRef(false);
  const [favorite,setFavorite]=useState('');
  const [saving,setSaving]=useState(false);
  const [reported,setReported]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{if(!viewed.current){viewed.current=true;void api('/public/destinations/'+id+'/events',send('POST',{kind:'view'}),false).catch(()=>{});}},[id]);
  function event(kind:string){void fetch('/v3/public/destinations/'+id+'/events',{...send('POST',{kind}),headers:{'Content-Type':'application/json'},keepalive:true}).catch(()=>{});}
  return <>{phone&&<p><a href={'tel:'+phone} onClick={()=>event('phone')}>Telepon pengelola</a></p>}{whatsapp&&<p><a href={'https://wa.me/'+whatsapp.slice(1)} target="_blank" rel="noopener noreferrer" onClick={()=>event('whatsapp')}>WhatsApp pengelola <span className="external-arrow" aria-hidden="true"/></a></p>}
    <button className="button button-outline" disabled={saving} onClick={async()=>{
      setSaving(true);
      try{await api('/favorites/'+id,{method:'POST'});setFavorite('Destinasi tersimpan di Favorit.');}
      catch(error){setFavorite(errorMessage(error));}finally{setSaving(false);}
    }}>Simpan ke Favorit</button><p role="status">{favorite}</p>
    <details><summary>Laporkan kesalahan informasi</summary><form className="stack" onSubmit={async e=>{
      e.preventDefault();const form=e.currentTarget;const message=new FormData(form).get('message');setBusy(true);
      try{await api('/public/destinations/'+id+'/reports',send('POST',{message}));form.reset();setReported('Laporan berhasil dikirim.');}
      catch(error){setReported(errorMessage(error));}finally{setBusy(false);}
    }}><label>Kesalahan yang ditemukan<textarea name="message" required maxLength={1500}/></label><button className="button" disabled={busy}>Kirim laporan</button><p role="status">{reported}</p></form></details></>;
}
