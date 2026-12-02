import {expect,test} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {randomBytes,randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import argon2 from 'argon2';
import {db} from '../apps/api/src/db';
import {encryptMfa,totp} from '../apps/api/src/mfa';

const id=randomUUID().slice(0,8);
const password=randomBytes(21).toString('base64url');
const email='browser.'+id+'@example.test';
const adminEmail='admin.browser.'+id+'@example.test';
const mfa=randomBytes(20);
const seedDetail='/destinasi/7223d132-aeb8-4ba0-a92a-000000000002';

test.afterAll(()=>db.end());

test('public responsive breakpoints, search, destination, map empty state, FAQ and keyboard',async({page})=>{
  for(const width of [360,390,768,1280]){
    await page.setViewportSize({width,height:900});
    await page.goto('/');
    await expect(page.getByRole('heading',{name:'Jelajahi Rancaknyo Sumatera Barat.'})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if(process.env.TEST_SCREENSHOTS&&(width===390||width===1280)){
      await mkdir(process.env.TEST_SCREENSHOTS,{recursive:true});
      await page.screenshot({path:process.env.TEST_SCREENSHOTS+'/beranda-'+width+'.png',fullPage:true,animations:'disabled'});
    }
  }
  const findings=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  expect(findings.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link',{name:'Ke konten'})).toBeFocused();
  await page.getByRole('textbox',{name:'Cari destinasi'}).fill('Lembah Harau');
  await page.getByRole('button',{name:'Cari destinasi'}).click();
  await expect(page.getByText('1 destinasi di halaman ini')).toBeVisible();
  await page.getByRole('button',{name:'Tampilkan peta'}).click();
  await expect(page.getByText('Belum ada destinasi dengan koordinat pada hasil ini.')).toBeVisible();
  await page.getByRole('heading',{name:'Lembah Harau'}).click();
  await expect(page).toHaveURL(new RegExp(seedDetail));
  await expect(page.getByText('DEMO · Entri contoh')).toBeVisible();
  await page.getByText('Laporkan kesalahan informasi').click();
  await page.getByLabel('Kesalahan yang ditemukan').fill('Laporan browser otomatis '+id);
  await page.getByRole('button',{name:'Kirim laporan'}).click();
  await expect(page.getByText('Laporan berhasil dikirim.')).toBeVisible();
  await page.getByRole('link',{name:'Bantuan'}).first().click();
  await expect(page.getByText('Bagaimana memastikan jadwal kunjungan?')).toBeVisible();
});

test('a category link keeps its filter after retrying the master data',async({page})=>{
  await page.goto('/');
  const category = page.getByRole('link',{name:/Alam/}).first();
  const href = await category.getAttribute('href');
  expect(href).toBeTruthy();
  const selected = new URL(href!,page.url()).searchParams.get('category');
  expect(selected).toBeTruthy();
  await page.route('**/v3/public/master/categories',route=>route.fulfill({
    status:503,contentType:'application/json',body:JSON.stringify({message:'Layanan belum tersedia.'}),
  }),{times:1});
  await category.click();
  await page.getByRole('button',{name:'Muat ulang pilihan filter'}).click();
  await expect(page.getByRole('combobox',{name:'Kategori',exact:true})).toHaveValue(selected!);
  await page.getByRole('button',{name:'Terapkan filter'}).click();
  expect(new URL(page.url()).searchParams.get('category')).toBe(selected);
});

async function mailLink(email:string,subject:string){
  const host=process.env.TEST_MAIL_URL||'http://127.0.0.1:8025';
  const result=await fetch(host+'/api/v1/search?query='+encodeURIComponent('to:'+email)).then(r=>r.json());
  const message=result.messages.find((m:{Subject:string})=>m.Subject===subject);
  const details=await fetch(host+'/api/v1/message/'+message.ID).then(r=>r.json());
  const link=new URL(details.Text.trim());
  expect(link.search).toBe('');
  return link.pathname+link.hash;
}

test('registration and login UI, partner onboarding, administrator MFA and review',async({page,browser})=>{
  await page.goto('/daftar');
  await page.getByLabel('Nama',{exact:true}).fill('Pengguna Browser');
  await page.getByLabel('Email',{exact:true}).fill(email);
  await page.getByLabel('Kata sandi',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Daftar',exact:true}).click();
  await expect(page.getByText('Buka kotak masuk untuk verifikasi email.')).toBeVisible();
  await page.goto(await mailLink(email,'Verifikasi email Rancak Trip'));
  await page.getByRole('button',{name:'Verifikasi email'}).click();
  await expect(page.getByText('Email terverifikasi.')).toBeVisible();
  await page.getByRole('link',{name:'Masuk',exact:true}).click();
  await page.getByLabel('Email',{exact:true}).fill(email);
  await page.getByLabel('Kata sandi',{exact:true}).fill(password);
  await page.getByRole('button',{name:'Masuk',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Pengguna Browser'})).toBeVisible();
  await page.goto(seedDetail);
  await page.getByRole('button',{name:'Simpan ke Favorit'}).click();
  await expect(page.getByText('Destinasi tersimpan di Favorit.')).toBeVisible();
  await page.goto('/favorit');
  await expect(page.getByRole('button',{name:'Hapus dari favorit'})).toBeVisible();
  await page.goto('/trip-planner');
  await page.getByLabel('Nama perjalanan').fill('Jadwal Browser');
  await page.getByLabel('Tanggal mulai').fill('2026-12-01');
  await page.getByLabel('Tanggal selesai').fill('2026-12-02');
  await page.getByLabel('Hari kunjungan').fill('2026-12-02');
  await page.getByLabel('Cari destinasi',{exact:true}).fill('harau');
  await page.getByRole('button',{name:'Cari rekomendasi'}).click();
  await expect(page.getByText('Sesuai kata kunci pencarian')).toBeVisible();
  await page.getByLabel('Tarif tiket maksimum (Rp)').fill('0');
  await page.getByRole('button',{name:'Cari rekomendasi'}).click();
  await expect(page.getByText('Belum ada destinasi yang cocok.')).toBeVisible();
  await page.getByRole('button',{name:'Pilih dari favorit'}).click();
  await page.getByRole('button',{name:/^Tambah /}).click();
  await page.getByRole('button',{name:'Simpan perjalanan'}).click();
  await expect(page.getByText('Perjalanan tersimpan.')).toBeVisible();
  await page.reload();
  await page.getByRole('button',{name:/Jadwal Browser/}).click();
  await expect(page.getByLabel('Jam kunjungan (WIB)')).toHaveValue('09:00');
  await page.goto('/profil');
  await page.getByRole('link',{name:'Dashboard',exact:true}).click();
  await page.getByRole('link',{name:'Pengajuan mitra',exact:true}).click();
  const org='Mitra Browser '+id;
  await page.getByLabel('Nama organisasi atau mitra').fill(org);
  await page.getByLabel('Deskripsi',{exact:true}).fill('Pengajuan dari pengujian browser.');
  await page.getByRole('button',{name:'Buat pengajuan'}).click();
  await page.getByRole('link',{name:'Buka pengajuan'}).click();
  await expect(page.getByRole('heading',{name:org})).toBeVisible();
  await page.getByLabel('Dokumen (PDF, JPG, PNG, WebP)').setInputFiles({
    name:'bukti.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')
  });
  await page.getByRole('button',{name:'Unggah bukti'}).click();
  await expect(page.getByText('Bukti 1')).toBeVisible();
  await page.getByRole('button',{name:'Ajukan verifikasi'}).click();
  await expect(page.getByText('Diajukan',{exact:true})).toBeVisible();
  const adminId=(await db.query("INSERT INTO users(email,password_hash,name,verified_at,mfa_secret) VALUES($1,$2,'Admin Browser',now(),$3) RETURNING id",[adminEmail,await argon2.hash(password),encryptMfa(mfa)])).rows[0].id;
  await db.query("INSERT INTO user_roles VALUES($1,'admin')",[adminId]);
  const admin=await browser.newPage();
  await admin.goto('/masuk');
  await admin.getByLabel('Email',{exact:true}).fill(adminEmail);
  await admin.getByLabel('Kata sandi',{exact:true}).fill(password);
  await expect(admin.getByLabel('Kode autentikator (Super Admin)')).toHaveCount(0);
  await admin.getByLabel('Masuk sebagai Super Admin').check();
  await admin.getByLabel('Kode autentikator (Super Admin)').fill(totp(mfa));
  await admin.getByRole('button',{name:'Masuk',exact:true}).click();
  await expect(admin.getByRole('heading',{name:'Admin Browser'})).toBeVisible();
  await admin.goto('/dashboard/verifikasi');
  await admin.getByRole('row',{name:new RegExp(org)}).getByRole('link',{name:'Tinjau'}).click();
  await admin.getByRole('combobox',{name:'Keputusan',exact:true}).selectOption('approved');
  await admin.getByRole('button',{name:'Simpan keputusan'}).click();
  await expect(admin.getByText('Disetujui',{exact:true})).toBeVisible();
  await page.goto('/profil');
  await page.getByRole('combobox',{name:'Peran',exact:true}).selectOption('pokdarwis');
  await page.getByRole('button',{name:'Aktifkan peran'}).click();
  await expect(page.getByText(email+' · Pokdarwis')).toBeVisible();
  await page.goto('/dashboard/destinasi/baru');
  const place='Destinasi Browser '+id;
  await page.getByLabel('Nama destinasi').fill(place);
  await page.getByLabel('Alamat',{exact:true}).fill('Alamat contoh browser');
  await page.getByLabel('Deskripsi',{exact:true}).fill('Deskripsi publikasi browser.');
  await page.getByRole('combobox',{name:'Organisasi',exact:true}).selectOption({label:org});
  await page.getByRole('combobox',{name:'Daerah',exact:true}).selectOption({label:'Kabupaten Agam'});
  await page.getByRole('combobox',{name:'Kategori',exact:true}).selectOption({label:'Alam'});
  await page.getByLabel('Telepon (format +62)').fill('+620000000001');
  await page.getByLabel('WhatsApp (format +62)').fill('+620000000002');
  await page.getByLabel('Lintang').fill('-0.5');
  await page.getByLabel('Bujur').fill('100.5');
  await page.getByRole('button',{name:'Simpan draf'}).click();
  await expect(page.getByRole('heading',{name:place})).toBeVisible();
  await page.getByRole('button',{name:'Kirim untuk ditinjau'}).click();
  await expect(page.getByText('Menunggu tinjauan',{exact:true}).first()).toBeVisible();
  await admin.goto('/dashboard/konten');
  await admin.getByRole('row',{name:new RegExp(place)}).getByRole('link',{name:'Tinjau'}).click();
  await admin.getByRole('button',{name:'Simpan keputusan'}).click();
  await expect(admin.getByText('Terbit',{exact:true}).first()).toBeVisible();
  const guest=await browser.newPage();
  const destinationId=page.url().split('/').at(-1);
  await guest.goto('/destinasi/'+destinationId);
  await expect(guest.getByRole('heading',{name:place})).toBeVisible();
  await expect(guest.getByRole('link',{name:'Telepon pengelola'})).toHaveAttribute('href','tel:+620000000001');
  await expect(guest.getByRole('link',{name:'WhatsApp pengelola'})).toHaveAttribute('href','https://wa.me/620000000002');
  await guest.goto('/eksplorasi?q='+encodeURIComponent(place));
  await guest.getByRole('button',{name:'Tampilkan peta'}).click();
  await expect(guest.getByRole('button',{name:place,exact:true})).toBeVisible();
  await guest.getByRole('button',{name:'Sorot pin '+place}).click();
  await expect(guest.getByRole('button',{name:'Sorot pin '+place})).toHaveAttribute('aria-pressed','true');
  await admin.getByLabel('Alasan pengarsipan').fill('Bersihkan fixture browser.');
  await admin.getByRole('button',{name:'Arsipkan destinasi'}).click();
  await expect(admin.getByText('Diarsipkan',{exact:true})).toBeVisible();
  await guest.close();
  await admin.close();
});
