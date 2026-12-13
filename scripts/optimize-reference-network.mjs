import { readFile, writeFile } from 'node:fs/promises';

// These assets are the captured storefront distribution. Keep the changes
// reproducible when scripts/prepare-reference.mjs refreshes the distribution.
async function replaceOnce(file, before, after) {
  let content = await readFile(file, 'utf8');
  if (content.includes(after)) return;
  if (content.split(before).length !== 2) throw new Error(`Expected one matching storefront pattern in ${file}`);
  await writeFile(file, content.replace(before, after));
}

const main = 'public/main-7B2C8OWX.js';
await replaceOnce(main, 'var Wo="nisa_visitor",xa=25e3,', 'var Wo="nisa_visitor",xa=45e3,');
await replaceOnce(main, 'this.heartbeatSub=et(0,xa)', 'this.heartbeatSub=et(1e3,xa)');
await replaceOnce(main, 'sendHeartbeat(){if(!this.sessionId)return;let t=this.auth.user()', 'lastHeartbeatPage=null;lastHeartbeatAt=0;sendHeartbeat(){if(!this.sessionId)return;if(this.lastHeartbeatPage===this.currentPage&&Date.now()-this.lastHeartbeatAt<5e3)return;this.lastHeartbeatPage=this.currentPage;this.lastHeartbeatAt=Date.now();let t=this.auth.user()');
await replaceOnce(main, 'checkVersion(){let t=this.versionEndpoint;', 'lastVersionCheck=0;checkVersion(){if(Date.now()-this.lastVersionCheck<6e4)return;this.lastVersionCheck=Date.now();let t=this.versionEndpoint;');

const categories = 'public/chunk-AEEC5HSK.js';
await replaceOnce(categories, 'X as c,a as s,aa as l,b as g,g as p', 'P as h,X as c,a as s,aa as l,b as g,g as p');
await replaceOnce(categories, 'http=l(m);getCategories(e){let r=new u;return e?.status&&(r=r.set("status",e.status)),this.http.get("categories",{params:r}).pipe(o=>new p(a=>{o.subscribe({next:n=>{if(!n.success){a.next([]);return}let i=n.data,f=Array.isArray(i)?i:i?.categories??[];a.next(f.map(C))},error:()=>a.next([]),complete:()=>a.complete()})}))}', 'http=l(m);requests=new Map;getCategories(e){let r=new u;e?.status&&(r=r.set("status",e.status));let key=r.toString(),cached=this.requests.get(key);if(cached&&Date.now()-cached.at<5e3)return cached.value;let value=this.http.get("categories",{params:r}).pipe(o=>new p(a=>{o.subscribe({next:n=>{if(!n.success){a.next([]);return}let i=n.data,f=Array.isArray(i)?i:i?.categories??[];a.next(f.map(C))},error:()=>a.next([]),complete:()=>a.complete()})}),h({bufferSize:1,refCount:!0}));return this.requests.set(key,{at:Date.now(),value}),value}');

// No load-on-scroll: every image loads eagerly instead of waiting for scroll,
// and reveal-on-scroll sections are visible immediately.
import { readFile as _read, writeFile as _write, readdir as _readdir } from 'node:fs/promises';
for (const name of await _readdir('public')) {
  if (!/^chunk-[A-Z0-9]+\.js$/i.test(name) && !/^main-[A-Z0-9]+\.js$/i.test(name)) continue;
  const file = 'public/' + name;
  const content = await _read(file, 'utf8');
  const eager = content.replace(/("loading"\s*,\s*)"lazy"/g, '$1"eager"').replace(/("loading"\s*,\s*)"lazy",/g, '$1"eager",');
  if (eager !== content) await _write(file, eager);
}
{
  const file = 'public/chunk-33JWFVR5.js';
  const content = await _read(file, 'utf8');
  const before = 'f(()=>{let e=this.host.nativeElement,t=this.delay();if(t>0&&(e.style.transitionDelay=`${t}ms`,e.style.setProperty("--reveal-stagger",`${t}ms`)),typeof IntersectionObserver>"u"){e.classList.add("is-visible");return}if(typeof window<"u"&&window.matchMedia?.("(prefers-reduced-motion: reduce)").matches){e.classList.add("is-visible");return}let n=this.repeat(),o=new IntersectionObserver(m=>{for(let s of m)s.isIntersecting?(s.target.classList.add("is-visible"),n||o.unobserve(s.target)):n&&s.target.classList.remove("is-visible")},{threshold:this.threshold(),rootMargin:this.rootMargin()});o.observe(e),this.destroyRef.onDestroy(()=>o.disconnect())})';
  const after = 'f(()=>{this.host.nativeElement.classList.add("is-visible")})';
  if (!content.includes(after)) {
    if (!content.includes(before)) throw new Error(`Expected reveal pattern in ${file}`);
    await _write(file, content.replace(before, after));
  }
}

// Catalog loads every product in one request instead of paging 12 at a time
// (the server caps limit at 100, which covers the whole catalog).
{
  const file = 'public/chunk-FV2LRBZ6.js';
  const content = await _read(file, 'utf8');
  if (!content.includes('limit=100;')) {
    if (!content.includes('limit=12;')) throw new Error(`Expected catalog limit pattern in ${file}`);
    await _write(file, content.replace('limit=12;', 'limit=100;'));
  }
}
