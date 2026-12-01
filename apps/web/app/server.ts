export async function publicData<T>(path:string):Promise<T>{
  const response=await fetch((process.env.API_INTERNAL_URL||'http://127.0.0.1:4000')+'/v3/public'+path,{cache:'no-store'});
  if (!response.ok) throw Error(String(response.status));
  return response.json();
}
