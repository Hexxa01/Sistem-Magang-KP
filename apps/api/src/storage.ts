import { S3Client, PutObjectCommand, GetObjectCommand, HeadBucketCommand, CreateBucketCommand } from '@aws-sdk/client-s3';
import type { Response } from 'express';
import { pipeline } from 'node:stream/promises';
import type { Readable } from 'node:stream';
import { fail } from './http';

const endpoint=process.env.S3_ENDPOINT;
const bucket=process.env.S3_BUCKET || 'rancak-private';
const credentials=process.env.S3_ACCESS_KEY && process.env.S3_SECRET_KEY ?
  {accessKeyId:process.env.S3_ACCESS_KEY,secretAccessKey:process.env.S3_SECRET_KEY}:undefined;
const storage=new S3Client({endpoint,credentials,region:process.env.S3_REGION||'us-east-1',forcePathStyle:!!endpoint,
  requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED'});
export async function storageReady() {
  await storage.send(new HeadBucketCommand({Bucket:bucket}));
}
export async function storageInit() {
  try { await storageReady(); }
  catch (error) {
    if (!endpoint || (error as {$metadata?:{httpStatusCode?:number}}).$metadata?.httpStatusCode!==404) throw error;
    try { await storage.send(new CreateBucketCommand({Bucket:bucket})); }
    catch (error) { if ((error as Error).name!=='BucketAlreadyOwnedByYou') throw error; }
  }
}
export async function put(key:string, data:Buffer, mime:string) {
  await storage.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:data,ContentType:mime}));
}
export async function read(key:string) {
  const object=await storage.send(new GetObjectCommand({Bucket:bucket,Key:key}));
  return Buffer.from(await object.Body!.transformToByteArray());
}
export async function stream(key:string,mime:string,res:Response,range?:string, attachment=false) {
  if (range && !/^bytes=\d*-\d*$/.test(range)) fail(416,'range','Rentang tidak didukung.');
  let result;
  try {result=await storage.send(new GetObjectCommand({Bucket:bucket,Key:key,Range:range}));}
  catch (e) {
    if ((e as Error).name==='InvalidRange') fail(416,'range','Rentang tidak tersedia.');
    throw e;
  }
  res.set({'Content-Type':mime,'Cache-Control':'private, no-store','Accept-Ranges':'bytes'});
  if (result.ContentLength!==undefined) res.set('Content-Length',String(result.ContentLength));
  if (attachment) res.attachment('bukti.'+({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf'}[mime]||'bin'));
  if (result.ContentRange) res.status(206).set('Content-Range',result.ContentRange);
  await pipeline(result.Body as Readable,res);
}
export function signature(data:Buffer) {
  if (data.subarray(0,3).equals(Buffer.from([255,216,255]))) return 'image/jpeg';
  if (data.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) return 'image/png';
  if (data.toString('ascii',0,4)==='RIFF' && data.toString('ascii',8,12)==='WEBP') return 'image/webp';
  if (data.toString('ascii',0,5)==='%PDF-') return 'application/pdf';
  if (data.toString('ascii',4,8)==='ftyp') return 'video/mp4';
  return '';
}
export async function payload(req:import('express').Request,allowed:string[],max:number) {
  const mime=req.get('content-type') || '';
  if (!allowed.includes(mime)) fail(422,'file_type','Jenis file tidak didukung.');
  if (Number(req.get('content-length'))>max) fail(413,'file_size','File terlalu besar.');
  const chunks:Buffer[]=[];
  let total=0;
  // Preserve the HTTP response if a streaming body exceeds its limit.
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    total+=chunk.length;
    if (total>max) {req.resume();fail(413,'file_size','File terlalu besar.');}
    chunks.push(chunk);
  }
  const data=Buffer.concat(chunks);
  if (signature(data)!==mime) fail(422,'file_signature','Isi file tidak cocok dengan jenisnya.');
  return {data,mime};
}
