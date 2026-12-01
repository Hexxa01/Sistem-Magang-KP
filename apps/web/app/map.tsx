'use client';
import {useEffect,useRef,useState} from 'react';
import {LngLatBounds, Map, Marker, NavigationControl} from 'maplibre-gl';
import type {Item} from './client';

export default function MapView({items,selected,onSelect}:{items:Item[];selected?:string;onSelect?:(id:string)=>void}){
  const root=useRef<HTMLDivElement>(null);
  const map=useRef<Map|null>(null);
  const markers=useRef<Marker[]>([]);
  const [locationStatus,setLocationStatus]=useState('');
  const [mapError,setMapError]=useState(false);
  const style=process.env.NEXT_PUBLIC_MAP_STYLE_URL ?? '/map/sumbar-style.json';
  const bundled=style==='/map/sumbar-style.json';
  useEffect(()=>{
    if(!root.current||!style)return;
    const instance=new Map({container:root.current,style,center:[100.4,-0.7],zoom:7,...(bundled?{maxBounds:[[95.5,-5.5],[104.8,3.3]]}: {})});
    map.current=instance;
    instance.addControl(new NavigationControl(),'top-right');
    instance.on('error',()=>setMapError(true));
    return ()=>{instance.remove();map.current=null;};
  },[style,bundled]);
  useEffect(()=>{
    const instance=map.current;
    if(!instance)return;
    markers.current.forEach(m=>m.remove());
    const bounds=new LngLatBounds();
    markers.current=items.flatMap(item=>{
      if(item.longitude===null||item.latitude===null)return [];
      const element=document.createElement('button');
      element.type='button';element.className='map-pin'+(selected===item.id?' selected':'');
      element.setAttribute('aria-label',item.name);
      element.onclick=()=>onSelect?.(item.id);
      const point:[number,number]=[item.longitude,item.latitude];
      bounds.extend(point);
      return [new Marker({element}).setLngLat(point).addTo(instance)];
    });
    const focus=items.find(item=>item.id===selected&&item.longitude!==null&&item.latitude!==null);
    if(focus) instance.jumpTo({center:[focus.longitude!,focus.latitude!],zoom:Math.max(instance.getZoom(),10)});
    else if(!bounds.isEmpty())instance.fitBounds(bounds,{maxZoom:13,padding:52,duration:0});
    return ()=>{markers.current.forEach(m=>m.remove());};
  },[items,selected,onSelect]);
  if(!style)return <div className="map-empty" role="status">Peta belum tersedia. Gunakan daftar destinasi atau tautan Google Maps yang tersedia pada detail.</div>;
  return <div className="map-wrap"><div className="map" ref={root} aria-label="Peta destinasi"/><div className="map-actions"><button type="button" className="button button-outline" onClick={()=>{
    if(!navigator.geolocation){setLocationStatus('Lokasi tidak tersedia pada perangkat ini.');return;}
    navigator.geolocation.getCurrentPosition(({coords})=>{
      if(bundled&&(coords.longitude<95.5||coords.longitude>104.8||coords.latitude< -5.5||coords.latitude>3.3)){
        setLocationStatus('Lokasi perangkat berada di luar cakupan peta dasar.');return;
      }
      map.current?.jumpTo({center:[coords.longitude,coords.latitude],zoom:11});setLocationStatus('Peta dipusatkan pada lokasi perangkat.');
    },()=>setLocationStatus('Lokasi tidak dapat diakses. Kamu masih dapat menggunakan peta.'),{timeout:10000});
  }}>Pusatkan lokasi</button><span role="status">{mapError?'Sebagian peta gagal dimuat. ':''}{locationStatus}</span></div>{bundled&&<p className="muted">Peta dasar Natural Earth menampilkan garis pantai dan pin destinasi. Untuk rute, gunakan tautan Google Maps di halaman detail.</p>}{!items.some(item=>item.latitude!==null&&item.longitude!==null)&&<p role="status">Belum ada destinasi dengan koordinat pada hasil ini.</p>}</div>;
}
