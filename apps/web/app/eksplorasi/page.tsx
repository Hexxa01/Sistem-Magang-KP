import {Suspense} from 'react';
import Explore from './view';
export const metadata={title:'Eksplorasi Destinasi'};
export default function Page(){return <Suspense fallback={<p className="shell">Memuat destinasi…</p>}><Explore/></Suspense>;}
