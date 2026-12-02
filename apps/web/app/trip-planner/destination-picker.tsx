'use client';
import {useEffect,useState} from 'react';
import {api,errorMessage,type Item,type Master,type Page} from '../client';

const filters=[
  {key:'region',resource:'regions',label:'Wilayah'},
  {key:'category',resource:'categories',label:'Kategori wisata'},
  {key:'facility',resource:'facilities',label:'Fasilitas'}
] as const;
type Match=Item & {recommendation_reason?:string};

export default function DestinationPicker({canAdd,onAdd}:{canAdd:boolean;onAdd:(item:Item)=>void}){
  const [options,setOptions]=useState<Master[][]>([]);
  const [masterError,setMasterError]=useState('');
  const [retry,setRetry]=useState(0);
  const [values,setValues]=useState<Record<string,string>>({});
  const [result,setResult]=useState<Page<Match>>();
  const [path,setPath]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let current=true;
    setMasterError('');
    Promise.all(filters.map(f=>api<Master[]>('/public/master/'+f.resource)))
      .then(rows=>{if(current)setOptions(rows);})
      .catch(e=>{if(current)setMasterError(errorMessage(e));});
    return ()=>{current=false;};
  },[retry]);
  async function load(source:string,page=1){
    setBusy(true);setError('');setPath(source);setResult(undefined);
    try{setResult(await api<Page<Match>>(source+(source.includes('?')?'&':'?')+'page='+page));}
    catch(e){setError(errorMessage(e));}finally{setBusy(false);}
  }
  function update(key:string,value:string){setValues({...values,[key]:value});}
  const query=new URLSearchParams(Object.entries(values).filter(([,value])=>value.trim())).toString();
  return <fieldset className="stack" disabled={busy}><legend>Pilih destinasi</legend>
    <label>Cari destinasi<input maxLength={100} value={values.q||''} onChange={e=>update('q',e.target.value)}/></label>
    {filters.map((f,index)=><label key={f.key}>{f.label}<select value={values[f.key]||''} onChange={e=>update(f.key,e.target.value)}>
      <option value="">Semua</option>{options[index]?.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
    </select></label>)}
    {masterError&&<p role="alert">{masterError} <button type="button" onClick={()=>setRetry(n=>n+1)}>Muat ulang filter</button></p>}
    <label>Tarif tiket maksimum (Rp)<input type="number" min={0} max={2147483647} step={1} value={values.maxPrice||''} onChange={e=>update('maxPrice',e.target.value)}/></label>
    <button type="button" onClick={()=>load('/public/recommendations?'+query)}>Cari rekomendasi</button>
    <button type="button" onClick={()=>load('/favorites')}>Pilih dari favorit</button>
    {busy&&<p role="status">Memuat destinasi…</p>}
    {error&&<p role="alert">{error}</p>}
    {result&&!result.items.length&&<p>Belum ada destinasi yang cocok.</p>}
    {!!result?.items.length&&!canAdd&&<p>Pilih hari kunjungan dalam rentang perjalanan untuk menambah destinasi.</p>}
    {result?.items.map(i=><div key={i.id}><button type="button" disabled={!canAdd} onClick={()=>onAdd(i)}>Tambah {i.name}</button>
      {i.recommendation_reason&&<p>{i.recommendation_reason}</p>}</div>)}
    {result&&(result.page>1||result.hasNext)&&<nav aria-label="Halaman pilihan destinasi">
      <button type="button" disabled={result.page===1} onClick={()=>load(path,result.page-1)}>Sebelumnya</button>
      <button type="button" disabled={!result.hasNext} onClick={()=>load(path,result.page+1)}>Berikutnya</button>
    </nav>}
  </fieldset>;
}
