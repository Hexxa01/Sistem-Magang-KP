import type {Metadata} from 'next';
import Link from 'next/link';
import type {ReactNode} from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import './style.css';

export const metadata:Metadata={title:{default:'Rancak Trip | Jelajahi Sumatera Barat',template:'%s | Rancak Trip'},description:'Temukan destinasi alam, budaya, dan kuliner Sumatera Barat.',referrer:'no-referrer'};
export function Brand(){return <Link href="/" className="brand"><span className="brandmark" aria-hidden="true"></span>Rancak<span>Trip</span></Link>;}
export default function Layout({children}:{children:ReactNode}){
  return <html lang="id"><body><a className="skip" href="#main">Ke konten</a><header className="site-header"><div className="shell header-inner"><Brand/><nav aria-label="Navigasi utama"><Link href="/">Beranda</Link><Link href="/eksplorasi">Eksplorasi</Link><Link href="/trip-planner">Trip Planner</Link><Link href="/favorit">Favorit</Link><Link href="/faq">Bantuan</Link></nav><Link href="/profil" className="button button-outline">Akun saya <span className="external-arrow" aria-hidden="true"/></Link></div></header><main id="main">{children}</main><footer><div className="shell footer-inner"><Brand/><p>Jelajahi rancaknyo Sumatera Barat.</p><Link href="/faq">Bantuan</Link></div></footer></body></html>;
}
