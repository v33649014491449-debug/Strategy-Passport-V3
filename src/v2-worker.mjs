import {serveAPI} from './v2-service.mjs';
import html from '../v2/index.html';
import css from '../v2/v2.css';
import app from '../dist/v2.js.txt';
export default {async fetch(request,env){
 const path=new URL(request.url).pathname;
 if(path.startsWith('/api/')){try{return await serveAPI(request,env.DB)}catch{return Response.json({error:'共享场数据服务暂时不可用'},{status:503})}}
 const staticFiles={'/':[html,'text/html'],'/index.html':[html,'text/html'],'/v2.css':[css,'text/css'],'/v2.js':[app,'application/javascript']};
 const file=staticFiles[path];
 return file?new Response(file[0],{headers:{'content-type':file[1]+'; charset=utf-8','cache-control':'no-cache','x-content-type-options':'nosniff'}}):new Response('Not found',{status:404});
}};

