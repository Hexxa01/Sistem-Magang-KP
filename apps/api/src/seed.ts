import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import {db,transaction} from './db';

const demo=[
  ['Jam Gadang','Kota Bukittinggi','Sejarah'],
  ['Lembah Harau','Kabupaten Lima Puluh Kota','Alam'],
  ['Danau Maninjau','Kabupaten Agam','Alam'],
  ['Kawasan Mandeh','Kabupaten Pesisir Selatan','Bahari'],
  ['Istano Basa Pagaruyung','Kabupaten Tanah Datar','Budaya'],
  ['Silokek','Kabupaten Sijunjung','Alam']
];
const actor='e215db25-e4b8-4670-b40b-3e53556e757c';
const org='e0e39bef-948b-4dc7-9072-875ec7cd7533';
async function run(){
  if(process.env.NODE_ENV==='production')throw Error('Seed DEMO hanya untuk pengembangan.');
  await transaction(async c=>{
    await c.query('SELECT pg_advisory_xact_lock(241131)');
    await c.query("INSERT INTO users(id,email,password_hash,name,suspended_at) VALUES ($1,'seed@rancak.invalid',$2,'Atribusi seed lokal',now()) ON CONFLICT(id) DO NOTHING",
      [actor,await argon2.hash(randomBytes(32))]);
    await c.query("INSERT INTO organizations(id,name,kind,status) VALUES($1,'Contoh Rancak Trip','pokdarwis','approved') ON CONFLICT(id) DO NOTHING",[org]);
    const province=(await c.query("INSERT INTO regions(name) VALUES('Sumatera Barat') ON CONFLICT(parent_id,name) DO UPDATE SET name=EXCLUDED.name RETURNING id")).rows[0].id;
    for(const name of ['Alam','Budaya','Kuliner','Bahari','Sejarah'])await c.query('INSERT INTO categories(name) VALUES($1) ON CONFLICT DO NOTHING',[name]);
    for(const name of ['Toilet','Parkir','Akses kursi roda','Musala'])await c.query('INSERT INTO facilities(name) VALUES($1) ON CONFLICT DO NOTHING',[name]);
    for(const [i,[name,region,category]] of demo.entries()){
      const id='7223d132-aeb8-4ba0-a92a-00000000000'+(i+1);
      const slug=name.toLowerCase().replaceAll(' ','-');
      const regionId=(await c.query('INSERT INTO regions(parent_id,name) VALUES($1,$2) ON CONFLICT(parent_id,name) DO UPDATE SET name=EXCLUDED.name RETURNING id',[province,region])).rows[0].id;
      const cat=(await c.query('SELECT id FROM categories WHERE name=$1',[category])).rows[0].id;
      if(!(await c.query('INSERT INTO destinations(id,organization_id) VALUES($1,$2) ON CONFLICT(id) DO NOTHING',[id,org])).rowCount)continue;
      const ver=(await c.query(`INSERT INTO content_versions(destination_id,version,author,status,name,slug,description,address,region_id,category_id,demo)
        VALUES($1,1,$2,'published',$3,$4,$5,$6,$7,$8,true) RETURNING id`,[id,actor,name,slug,
        'Entri contoh Rancak Trip. Konten destinasi, tarif, jadwal, koordinat, dan kontak belum diverifikasi.','Alamat lengkap belum diverifikasi.',regionId,cat])).rows[0].id;
      await c.query('UPDATE destinations SET published_version_id=$2 WHERE id=$1',[id,ver]);
    }
    await c.query(`INSERT INTO faq(id,question,answer) VALUES('b18c29bd-6208-4b49-b73a-4ca878ea6121',
      'Bagaimana memastikan jadwal kunjungan?','Periksa status dan waktu pembaruannya di detail destinasi, lalu hubungi pengelola melalui kontak yang tersedia.') ON CONFLICT(id) DO NOTHING`);
  });
}
run().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>db.end());
