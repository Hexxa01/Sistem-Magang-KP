import 'reflect-metadata';
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Module, Res } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import express, { type Request,type Response,type NextFunction } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ItineraryController } from './itineraries';
import { AuthController } from './auth';
import { ActivityController,AdminController } from './admin';
import { CatalogController,FavoritesController,DestinationController } from './catalog';
import { MediaController } from './media';
import { PartnerController } from './partners';
import { db } from './db';
import { storageReady } from './storage';
import { fail } from './http';

@Controller()
class ContractController {
  @Get('openapi.json')
  read(@Res() res:Response){
    return res.sendFile(resolve(__dirname,'../../../packages/contracts/openapi.json'));
  }
}
@Controller('health')
class HealthController {
  @Get()
  live(){return {ok:true};}
  @Get('ready')
  async ready(){
    try {await db.query('SELECT 1 FROM migrations LIMIT 1'); await storageReady(); return {ok:true};}
    catch {fail(503,'not_ready','Prasyarat aplikasi belum siap.');}
  }
}
@Catch()
class Errors implements ExceptionFilter {
  catch(error:unknown,host:ArgumentsHost) {
    const http=host.switchToHttp(),res=http.getResponse<Response>();
    if(res.headersSent) {res.destroy();return;}
    const info=error as {code?:string;status?:number};
    let status=500,payload:object={code:'internal_error',message:'Terjadi kesalahan server.'};
    if (error instanceof HttpException) {
      status=error.getStatus();
      const response=error.getResponse();
      payload=typeof response==='string'?{code:'request_failed',message:response}:
        'code' in response?response:{code:'request_failed',message: 'Permintaan tidak dapat diproses.'};
    } else if (info.code==='23505'||info.code==='23503') {
      status=409;payload={code:'data_conflict',message:'Data sudah ada, sedang dipakai, atau referensi tidak tersedia.'};
    } else if (info.status===400||info.status===413) {
      status=info.status;payload={code:'invalid_body',message:'Isi permintaan tidak valid.'};
    }
    if(status===500) console.error(JSON.stringify({event:'internal_error',id:res.getHeader('x-request-id'),type:(error as Error).name,code:info.code}));
    res.status(status).json({...payload,requestId:res.getHeader('x-request-id')});
  }
}
@Module({controllers:[ItineraryController,ContractController,HealthController,AuthController,CatalogController,FavoritesController,DestinationController,PartnerController,AdminController,ActivityController,MediaController]})
class AppModule {}

async function main(){
  const origins=(process.env.WEB_ORIGIN||'http://localhost:3000').split(',').map(o=>o.trim());
  if (process.env.NODE_ENV==='production' && (!origins.every(o=>o.startsWith('https://')) || !/^[0-9a-f]{64}$/i.test(process.env.MFA_KEY||'') || !process.env.DATABASE_URL || !process.env.SMTP_URL))
    throw new Error('Production requires HTTPS WEB_ORIGIN, MFA_KEY, DATABASE_URL and SMTP_URL');
  const app=await NestFactory.create(AppModule,{bodyParser:false,logger:false});
  if (process.env.TRUST_PROXY_HOPS) app.getHttpAdapter().getInstance().set('trust proxy',Number(process.env.TRUST_PROXY_HOPS));
  app.setGlobalPrefix('v3');
  app.use((req:Request,res:Response,next:NextFunction)=>{
    const start=performance.now(),id=randomUUID();
    res.setHeader('x-request-id',id);
    res.on('finish',()=>console.log(JSON.stringify({event:'request',id,method:req.method,status:res.statusCode,ms:Math.round(performance.now()-start)})));
    next();
  });
  app.use(helmet(),cookieParser());
  app.enableCors({origin:origins,credentials:true});
  app.use((req:Request,res:Response,next:NextFunction)=>{
    if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
      const origin=req.get('origin');
      if ((origin&&!origins.includes(origin)) || (!origin && (req.cookies?.rt_access||req.cookies?.rt_refresh))) {
        res.status(403).json({code:'csrf',message:'Asal permintaan tidak diizinkan.',requestId:res.getHeader('x-request-id')});
        return;
      }
    }
    if (req.path.startsWith('/v3/auth') || req.path.startsWith('/v3/admin') || req.path.startsWith('/v3/partner') ||
       req.path.startsWith('/v3/analytics') || req.path.startsWith('/v3/notifications')) res.setHeader('Cache-Control','private, no-store');
    next();
  });
  const rate=(limit:number)=>rateLimit({windowMs:60000,limit,standardHeaders:'draft-8',legacyHeaders:false,
    handler:(_req,res)=>res.status(429).json({code:'rate_limit',message:'Terlalu banyak permintaan. Coba sebentar lagi.',requestId:res.getHeader('x-request-id')})});
  app.use('/v3',rate(360));
  for (const path of ['/v3/auth/login','/v3/auth/register','/v3/auth/reset','/v3/auth/verify']) app.use(path,rate(15));
  let activeUploads=0;
  app.use((req:Request,res:Response,next:NextFunction)=>{
    if(req.method!=='POST'||!/^\/v3\/partner\/(destinations\/[^/]+\/media|applications\/[^/]+\/documents)\/?$/i.test(req.path)){next();return;}
    if(activeUploads>=3){res.status(429).json({code:'upload_busy',message:'Antrean unggahan penuh. Coba lagi.',requestId:res.getHeader('x-request-id')});return;}
    activeUploads++;
    res.once('close',()=>{activeUploads--;});
    next();
  });
  app.use(express.json({limit:'64kb'}));
  app.useGlobalFilters(new Errors());
  app.enableShutdownHooks();
  await app.listen(Number(process.env.API_PORT||4000),process.env.API_HOST||'0.0.0.0');
  console.log(JSON.stringify({event:'api_started'}));
}
main().catch(()=>{console.error(JSON.stringify({event:'api_start_failed'}));process.exitCode=1;});
