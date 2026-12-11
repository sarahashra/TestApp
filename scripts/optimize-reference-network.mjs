import { readFile, writeFile } from 'node:fs/promises';

// These assets are the captured storefront distribution. Keep the changes
// reproducible when scripts/prepare-reference.mjs refreshes the distribution.
async function replaceOnce(file, before, after) {
  let content = await readFile(file, 'utf8');
  if (content.includes(after)) return;
  if (content.split(before).length !== 2) throw new Error(`Expected one matching storefront pattern in ${file}`);
  await writeFile(file, content.replace(before, after));
}

const main = 'public/main-QVJBXEMY.js';
await replaceOnce(main, 'var Wo="nisa_visitor",xa=25e3,', 'var Wo="nisa_visitor",xa=45e3,');
await replaceOnce(main, 'this.heartbeatSub=et(0,xa)', 'this.heartbeatSub=et(1e3,xa)');
await replaceOnce(main, 'sendHeartbeat(){if(!this.sessionId)return;let t=this.auth.user()', 'lastHeartbeatPage=null;lastHeartbeatAt=0;sendHeartbeat(){if(!this.sessionId)return;if(this.lastHeartbeatPage===this.currentPage&&Date.now()-this.lastHeartbeatAt<5e3)return;this.lastHeartbeatPage=this.currentPage;this.lastHeartbeatAt=Date.now();let t=this.auth.user()');
await replaceOnce(main, 'checkVersion(){let t=this.versionEndpoint;', 'lastVersionCheck=0;checkVersion(){if(Date.now()-this.lastVersionCheck<6e4)return;this.lastVersionCheck=Date.now();let t=this.versionEndpoint;');

const categories = 'public/chunk-AEEC5HSK.js';
await replaceOnce(categories, 'X as c,a as s,aa as l,b as g,g as p', 'P as h,X as c,a as s,aa as l,b as g,g as p');
await replaceOnce(categories, 'http=l(m);getCategories(e){let r=new u;return e?.status&&(r=r.set("status",e.status)),this.http.get("categories",{params:r}).pipe(o=>new p(a=>{o.subscribe({next:n=>{if(!n.success){a.next([]);return}let i=n.data,f=Array.isArray(i)?i:i?.categories??[];a.next(f.map(C))},error:()=>a.next([]),complete:()=>a.complete()})}))}', 'http=l(m);requests=new Map;getCategories(e){let r=new u;e?.status&&(r=r.set("status",e.status));let key=r.toString(),cached=this.requests.get(key);if(cached&&Date.now()-cached.at<5e3)return cached.value;let value=this.http.get("categories",{params:r}).pipe(o=>new p(a=>{o.subscribe({next:n=>{if(!n.success){a.next([]);return}let i=n.data,f=Array.isArray(i)?i:i?.categories??[];a.next(f.map(C))},error:()=>a.next([]),complete:()=>a.complete()})}),h({bufferSize:1,refCount:!0}));return this.requests.set(key,{at:Date.now(),value}),value}');
