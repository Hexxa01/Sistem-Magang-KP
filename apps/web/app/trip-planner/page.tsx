'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {api,errorMessage,send,formatIDR,type Item,type Page} from '../client';

type Stop={destination_id:string;name?:string;visit_time:string;duration_minutes:number;notes:string;price?:number|null;archived?:boolean;status?:string};
type Plan={id?:string;revision?:number;name:string;start_date:string;end_date:string;notes:string;days:{date:string;items:Stop[]}[]};
const blank=():Plan=>({name:'',start_date:'',end_date:'',notes:'',days:[]});
const minutes=(time:string)=>Number(time.slice(0,2))*60+Number(time.slice(3));
export default function Planner(){
  const [plan,setPlan]=useState<Plan>(blank);
  const [list,setList]=useState<Page<Plan>>();
  const [page,setPage]=useState(1);
  const [version,refresh]=useState(0);
  const [q,search]=useState('');
  const [items,setItems]=useState<Item[]>([]);
  const [date,setDate]=useState('');
  const [message,report]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    api<Page<Plan>>('/itineraries?page='+page).then(data=>{if(active)setList(data);}).catch(e=>{if(active)report(errorMessage(e));});
    return ()=>{active=false;};
  },[page,version]);
  async function action(fn:()=>Promise<void>){
    setBusy(true);report('');
    try{await fn();}catch(e){report(errorMessage(e));}finally{setBusy(false);}
  }
  function stops(day:string,values:Stop[]){
    setPlan({...plan,days:[...plan.days.filter(d=>d.date!==day),{date:day,items:values}].sort((a,b)=>a.date.localeCompare(b.date))});
  }
  const all=plan.days.flatMap(d=>d.items);
  return <section className="shell page-section narrow"><h1>Trip Planner</h1>
    <p role="status">{message}</p><fieldset disabled={busy} className="stack"><legend>Perjalanan saya</legend>
    {list?.items.map(p=><button key={p.id} onClick={()=>action(async()=>{setPlan(await api<Plan>('/itineraries/'+p.id));setDate('');})}>{p.name} · {p.start_date}</button>)}
    {page>1&&<button onClick={()=>setPage(page-1)}>Sebelumnya</button>}{list?.hasNext&&<button onClick={()=>setPage(page+1)}>Berikutnya</button>}
    <button onClick={()=>{setPlan(blank());setDate('');}}>Perjalanan baru</button></fieldset>
    <form className="panel stack" onSubmit={e=>{e.preventDefault();void action(async()=>{
      const saved=await api<{id:string;revision:number}>(plan.id?'/itineraries/'+plan.id:'/itineraries',send(plan.id?'PATCH':'POST',plan));
      setPlan(await api<Plan>('/itineraries/'+saved.id));refresh(v=>v+1);report('Perjalanan tersimpan.');
    });}}><fieldset className="stack" disabled={busy}><legend>Itinerary privat</legend>
    <label>Nama perjalanan<input required maxLength={120} value={plan.name} onChange={e=>setPlan({...plan,name:e.target.value})}/></label>
    <label>Tanggal mulai<input required type="date" value={plan.start_date} onChange={e=>setPlan({...plan,start_date:e.target.value})}/></label>
    <label>Tanggal selesai<input required type="date" min={plan.start_date} value={plan.end_date} onChange={e=>setPlan({...plan,end_date:e.target.value})}/></label>
    <label>Catatan<textarea maxLength={2000} value={plan.notes} onChange={e=>setPlan({...plan,notes:e.target.value})}/></label>
    <label>Hari kunjungan<input type="date" min={plan.start_date} max={plan.end_date} value={date} onChange={e=>setDate(e.target.value)}/></label>
    <label>Cari destinasi<input value={q} maxLength={100} onChange={e=>search(e.target.value)}/></label>
    <button type="button" onClick={()=>action(async()=>setItems((await api<Page<Item>>('/public/recommendations?q='+encodeURIComponent(q))).items))}>Cari rekomendasi</button>
    <button type="button" onClick={()=>action(async()=>setItems((await api<Page<Item>>('/favorites')).items))}>Pilih dari favorit</button>
    {items.map(i=><button type="button" key={i.id} disabled={!date||date<plan.start_date||date>plan.end_date} onClick={()=>stops(date,[...(plan.days.find(d=>d.date===date)?.items||[]),{destination_id:i.id,name:i.name,visit_time:'09:00',duration_minutes:60,notes:'',price:i.price,status:i.operational_status??undefined}])}>Tambah {i.name}</button>)}
    {plan.days.map(day=><section key={day.date}><h2>{day.date}</h2>{day.items.map((s,index)=>{
      const change=(values:Partial<Stop>)=>stops(day.date,day.items.map((x,n)=>n===index?{...x,...values}:x));
      const move=(to:number)=>{const copy=[...day.items];[copy[index],copy[to]]=[copy[to],copy[index]];stops(day.date,copy);};
      const conflict=day.items.some((x,n)=>n!==index&&minutes(s.visit_time)<minutes(x.visit_time)+x.duration_minutes&&minutes(x.visit_time)<minutes(s.visit_time)+s.duration_minutes);
      return <div className="panel stack" key={index}><strong>{s.name||'Destinasi diarsipkan'}</strong>
      {s.archived&&<span>Destinasi diarsipkan</span>}{s.status&&s.status!=='open'&&<span>Destinasi sedang tutup atau dalam perawatan</span>}
      {conflict&&<span>Waktu kunjungan bertabrakan</span>}
      <label>Jam kunjungan (WIB)<input type="time" required value={s.visit_time} onChange={e=>change({visit_time:e.target.value})}/></label>
      <label>Durasi (menit)<input type="number" required min={1} max={1440} value={s.duration_minutes} onChange={e=>change({duration_minutes:Number(e.target.value)})}/></label>
      <label>Catatan kunjungan<input maxLength={1000} value={s.notes} onChange={e=>change({notes:e.target.value})}/></label>
      <button type="button" disabled={!index} onClick={()=>move(index-1)}>Naik</button><button type="button" disabled={index===day.items.length-1} onClick={()=>move(index+1)}>Turun</button>
      <button type="button" onClick={()=>stops(day.date,day.items.filter((_,n)=>n!==index))}>Keluarkan dari jadwal</button></div>;
    })}</section>)}
    <p>Estimasi tiket dengan tarif tersedia {formatIDR(all.reduce((sum,s)=>sum+(s.price??0),0))}. Tarif belum tersedia untuk {all.filter(s=>s.price==null).length} kunjungan.</p>
    <button className="button">Simpan perjalanan</button>
    {plan.id&&<><button type="button" onClick={()=>setPlan({...plan,id:undefined,revision:undefined,name:('Salinan '+plan.name).slice(0,120)})}>Duplikasi perjalanan</button>
    <button type="button" onClick={()=>action(async()=>{await navigator.clipboard.writeText([plan.name,plan.start_date+' — '+plan.end_date,...plan.days.flatMap(d=>[d.date,...d.items.map(s=>s.visit_time+' WIB · '+(s.name||'Destinasi diarsipkan'))])].join('\n'));report('Itinerary tersalin untuk dibagikan.');})}>Salin itinerary</button>
    <button type="button" onClick={()=>{if(window.confirm('Hapus perjalanan ini?'))void action(async()=>{await api('/itineraries/'+plan.id,{method:'DELETE'});setPlan(blank());refresh(v=>v+1);report('Perjalanan dihapus.');});}}>Hapus perjalanan</button></>}
    </fieldset></form><Link href="/masuk">Masuk sebagai wisatawan</Link></section>;
}
