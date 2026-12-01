import type {components} from '../../../packages/contracts/types';

export class ApiError extends Error {
  constructor(public status:number,message:string){super(message);}
}
let refresh:Promise<Response>|undefined;
export async function api<T>(path:string,init?:RequestInit,renew=true):Promise<T>{
  const result=await fetch('/v3'+path,{...init,headers:{...(!(init?.body instanceof Blob)&&init?.body?{'Content-Type':'application/json'}:{}),...init?.headers},cache:'no-store'});
  if(result.status===401&&renew&&!['/auth/login','/auth/register','/auth/refresh'].includes(path)){
    refresh??=fetch('/v3/auth/refresh',{method:'POST'}).finally(()=>{refresh=undefined;});
    if((await refresh).ok)return api(path,init,false);
  }
  const data=await result.json().catch(()=>null);
  if(!result.ok)throw new ApiError(result.status,data?.message||'Layanan tidak dapat diakses.');
  return data;
}
export const send=(method:string,value:unknown)=>({method,body:JSON.stringify(value)});
export function errorMessage(error:unknown){return error instanceof Error?error.message:'Permintaan gagal.';}
export type Master=components['schemas']['Master'];
export type Item=components['schemas']['Destination'];
export type Detail=components['schemas']['DestinationDetail'];
export type Page<T>={items:T[];page:number;hasNext:boolean};
export const statuses:Record<string,string>={open:'Buka',closed:'Tutup sementara',maintenance:'Dalam perawatan',draft:'Draf',submitted:'Diajukan',under_review:'Dalam tinjauan',returned:'Perlu revisi',approved:'Disetujui',rejected:'Ditolak',suspended:'Ditangguhkan',pending_review:'Menunggu tinjauan',published:'Terbit',archived:'Diarsipkan',discarded:'Draf dibatalkan',processing:'Diproses',failed:'Gagal',resolved:'Selesai',dismissed:'Ditutup'};
export const formatIDR=(value:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(value);
export const dateID=(value:string)=>new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(new Date(value))+' WIB';
