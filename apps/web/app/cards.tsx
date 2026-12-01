import Link from 'next/link';
import {formatIDR,statuses,type Item} from './client';

export function Illustration({kind=''}:{kind?:string}){return <div className={'illustration '+kind} role="img" aria-label="Ilustrasi lanskap Minangkabau"><span>Ilustrasi</span></div>;}
export function DestinationCard({item}:{item:Item & {recommendation_reason?:string}}){
  return <article className="destination-card"><Link href={'/destinasi/'+item.id} className="destination-link">
    <div className="destination-image">{item.cover?<picture><img src={'/v3/public/media/'+item.cover.id+'/thumbnail'} alt={item.cover.alt} loading="lazy" /></picture>:<Illustration kind={item.category.toLowerCase()}/>}
    {item.demo&&<span className="demo">DEMO</span>}</div>
    <div className="destination-body"><div className="destination-meta"><span>{item.category} · {item.region}</span>{item.operational_status&&<span className={'status '+item.operational_status}>{statuses[item.operational_status]}</span>}</div>
    <h3>{item.name}</h3>{item.recommendation_reason&&<p className="muted">{item.recommendation_reason}</p>}<div className="destination-bottom"><span>{item.price===null?'Tarif belum tersedia':formatIDR(item.price)}</span><span className="external-arrow" aria-hidden="true"/></div></div></Link></article>;
}
