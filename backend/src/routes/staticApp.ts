import {Hono} from 'hono';
import type {Env} from '../types';

export const staticApp=new Hono<Env>();
staticApp.get('/app',c=>c.env.ASSETS?c.redirect('/app/',308):c.json({error:'not_found'},404));
staticApp.on(['GET','HEAD'],'/app/*',async c=>{
 const assets=c.env.ASSETS;
 if(!assets)return c.json({error:'not_found'},404);
 const response=await assets.fetch(c.req.raw);
 // The HTML shell is public and contains no personal data. Prevent stale HTML
 // or old shell being reopened from an HTTP cache after logout.
 const headers=new Headers(response.headers);
 headers.set('Cache-Control','no-store');
 headers.set('X-Content-Type-Options','nosniff');
 headers.set('Referrer-Policy','no-referrer');
 headers.set('X-Frame-Options','DENY');
 headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; worker-src 'none'");
 return new Response(response.body,{status:response.status,headers});
});
