import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && e.name !== "sw.js")
  .map((e) => (e.parentPath + "/" + e.name).replace(/^.*?dist\//, "/"));
const cachePaths = files.map((path) => (path === "/index.html" ? "/" : path));
const version = createHash("sha256");
for (const f of files) version.update(readFileSync("dist" + f));
const cache = "clear-skies-" + version.digest("hex").slice(0, 12);
writeFileSync(
  "dist/sw.js",
  `const name=${JSON.stringify(cache)};
self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(c=>c.addAll(${JSON.stringify(cachePaths)}.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('clear-skies-')&&k!==name).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/'))return;
if(e.request.mode==='navigate'){
  e.respondWith(fetch(e.request,{cache:'no-store'}).then(response=>{
    if(response.ok || response.status < 500) return response;
    return caches.open(name).then(async cache=>(await cache.match('/')) || response);
  }).catch(async error=>{
    const cache=await caches.open(name);
    const saved=await cache.match('/');
    if(saved) return saved;
    throw error;
  }));
  return;
}
e.respondWith(caches.open(name).then(async c=>(await c.match(e.request))||fetch(e.request)))});
`,
);
