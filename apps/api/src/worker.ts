import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { db } from './db';
import { put,read,storageInit } from './storage';

const exec=promisify(execFile);
let stop=false;
process.on('SIGTERM',()=>{stop=true;});
process.on('SIGINT',()=>{stop=true;});

async function poll() {
  const job=(await db.query(`UPDATE destination_media SET lease_until=now()+interval '10 minutes' WHERE id=(
    SELECT id FROM destination_media WHERE state='processing' AND (lease_until IS NULL OR lease_until<now())
    ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id,source_key,mime,lease_until::text AS lease`)).rows[0];
  if (!job) return false;
  const key='processed/'+job.id;
  try {
    const data=await read(job.source_key);
    if (job.mime==='video/mp4') {
      const dir=await mkdtemp(join(tmpdir(),'rancak-media-'));
      try {
        const source=join(dir,'source.mp4'),video=join(dir,'video.mp4'),thumb=join(dir,'thumb.webp');
        await writeFile(source,data);
        const {stdout}=await exec('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-show_entries','format=duration:stream=codec_type','-of','json',source],{timeout:10000});
        const info=JSON.parse(stdout);
        const duration=Number(info.format?.duration);
        if (!(duration>0&&duration<=60) || !info.streams?.some((s:{codec_type:string})=>s.codec_type==='video')) throw new Error('invalid_video');
        await exec('ffmpeg',['-v','error','-nostdin','-protocol_whitelist','file,pipe','-threads','2','-i',source,
          '-map','0:v:0','-map','0:a:0?','-map_metadata','-1','-map_chapters','-1','-vf',
          "scale=w='min(1280,iw)':h=-2",'-t','60','-threads','2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',video],{timeout:240000});
        await exec('ffmpeg',['-v','error','-nostdin','-i',video,'-frames:v','1','-vf','scale=480:-1',thumb],{timeout:15000});
        await put(key,await readFile(video),'video/mp4');
        await put(key+'/thumbnail',await readFile(thumb),'image/webp');
      } finally { await rm(dir,{recursive:true,force:true}); }
    } else {
      await put(key,await sharp(data,{limitInputPixels:24000000}).rotate().resize({width:1800,withoutEnlargement:true}).webp().toBuffer(),'image/webp');
      await put(key+'/thumbnail',await sharp(data,{limitInputPixels:24000000}).rotate().resize({width:480,withoutEnlargement:true}).webp().toBuffer(),'image/webp');
    }
    await db.query(`UPDATE destination_media SET state='pending_review',object_key=$2,thumbnail_key=$3,lease_until=NULL
      WHERE id=$1 AND state='processing' AND lease_until=$4`,[job.id,key,key+'/thumbnail',job.lease]);
  } catch (error) {
    await db.query(`UPDATE destination_media SET state='failed',failure='Media tidak dapat diproses.',lease_until=NULL
      WHERE id=$1 AND state='processing' AND lease_until=$2`,[job.id,job.lease]);
    console.error(JSON.stringify({event:'media_failed',id:job.id,type:(error as Error).name}));
  }
  return true;
}
async function main(){
  for(let i=0;i<15;i++){
    try {await storageInit();break;}
    catch(error){if(i===14)throw error;await new Promise(resolve=>setTimeout(resolve,2000));}
  }
  while(!stop) {
    try { if (await poll()) continue; }
    catch {console.error(JSON.stringify({event:'worker_poll_failed'}));}
    await new Promise(resolve=>setTimeout(resolve,1500));
  }
}
main().catch(()=>{console.error(JSON.stringify({event:'worker_start_failed'}));process.exitCode=1;}).finally(()=>db.end());
