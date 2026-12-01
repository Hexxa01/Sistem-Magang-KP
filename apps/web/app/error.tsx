'use client';
export default function ErrorPage({reset}:{reset:()=>void}){return <div className="shell page-section"><h1>Halaman belum dapat dimuat</h1><button className="button" onClick={reset}>Coba lagi</button></div>;}
