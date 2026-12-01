import Dashboard from './view';
export const metadata={title:'Dashboard',robots:{index:false,follow:false}};
export default async function Page({params}:{params:Promise<{section?:string[]}>}){return <Dashboard route={(await params).section||[]}/>;}
