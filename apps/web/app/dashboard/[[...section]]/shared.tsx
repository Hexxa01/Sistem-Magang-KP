'use client';
import {useEffect,useState,type ReactNode} from 'react';
import {api,errorMessage,statuses,type Page} from '../../client';

export function useData<T>(path:string|null){
  const [state,setState]=useState<{data:T|null;error:string;ready:boolean}>({data:null,error:'',ready:false});
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    if(!path)return;
    let active=true;
    api<T>(path).then(data=>{if(active)setState({data,error:'',ready:true});})
      .catch(e=>{if(active)setState({data:null,error:errorMessage(e),ready:true});});
    return ()=>{active=false;};
  },[path,revision]);
  return {...state,reload:()=>setRevision(v=>v+1)};
}
export function Data<T>({path,children}:{path:string;children:(data:T,reload:()=>void)=>ReactNode}){
  const {data,error,ready,reload}=useData<T>(path);
  if(error)return <p role="alert" className="error">{error} <button className="link-button" onClick={reload}>Coba lagi</button></p>;
  if(!ready||data===null)return <p role="status">Memuat data…</p>;
  return children(data,reload);
}
export function Status({value}:{value:string}){return <span className={'status '+value}>{statuses[value]||value}</span>;}
export function Table({headers,rows}:{headers:string[];rows:ReactNode[][]}){
  if(!rows.length)return <p className="panel" role="status">Belum ada data.</p>;
  return <div className="panel table-wrap"><table className="data-table"><thead><tr>{headers.map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>;
}
export function Listing<T>({path,search=false,filters,children}:{path:string;search?:boolean;filters?:ReactNode;children:(rows:T[],reload:()=>void)=>ReactNode}){
  const [page,setPage]=useState(1);
  const [query,setQuery]=useState('');
  const url=path+(path.includes('?')?'&':'?')+'page='+page+(query?'&'+query:'');
  return <>{(search||filters)&&<form className="panel actions" onSubmit={e=>{
    e.preventDefault();const p=new URLSearchParams();for(const [k,v] of new FormData(e.currentTarget))if(String(v).trim())p.set(k,String(v));setPage(1);setQuery(p.toString());
  }}>{search&&<label>Cari<input name="q" maxLength={100}/></label>}{filters}<button className="button">Terapkan</button></form>}
    <Data<Page<T>> key={url} path={url}>{(data,reload)=><>{children(data.items,reload)}<div className="toolbar"><button className="button button-outline" disabled={page===1} onClick={()=>setPage(page-1)}>Sebelumnya</button><span>Halaman {page}</span><button className="button button-outline" disabled={!data.hasNext} onClick={()=>setPage(page+1)}>Berikutnya</button></div></>}</Data></>;
}
export const values=(v:FormData)=>Object.fromEntries(v.entries());
