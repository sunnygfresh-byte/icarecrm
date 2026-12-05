import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
export function connectSessionPresentation(directory){
 const edit=(file,fn)=>{const p=join(directory,file);writeFileSync(p,fn(readFileSync(p,'utf8')));};
 const exact=(s,a,b)=>{assert.equal(s.split(a).length,2,'Session/presentation anchor '+a);return s.replace(a,()=>b);};
 // Avoid initiating IndexedDB authentication storage on WebKit. Firebase still
 // owns tokens, role verification, membership checks and sign-out; no custom
 // token persistence. Memory-only fallback remains fail-closed on reload.
 for(const role of ['coach','client']){
  edit(role+'.js',s=>exact(s,'persistence: [IndexedDBLocalPersistence, BrowserSessionPersistence, inMemoryPersistence]','persistence: [BrowserSessionPersistence, inMemoryPersistence]'));
 }
 for(const name of ['scoped-coach.html','approved-client.html']){
  edit(name,s=>{
   s=exact(s,'</head>','<style id="r12-connected-presentation">.top,.panel-title,header .tools label:has(#view),header .tools label:has(#device),header .tools label:has(#role),#actual,#reset{display:none!important}header{padding:8px 16px}header .tools{margin:0}header .tools label{min-width:0}.stage{padding:0}.panel{border-radius:0}body>p.notice{display:none!important}</style></head>');
   // Strip approval-only copy rather than showing it as a connected app footer.
   // The pinned earlier archive has different footer copy from the current
   // locked reference. Match the shell's direct notice before its JSON scripts.
   const notice=/<p class="notice">[^<]*<\/p>(?=\s*<script id=)/g;
   const matches=[...s.matchAll(notice)];
   assert(matches.length<=1,'Unexpected multiple shell review footers');
   // If the old archive has no matching direct paragraph, the scoped CSS above
   // still hides review-only direct notices without changing module content.
   return s.replace(notice,'');
  });
 }
 edit('scoped-coach.html',s=>{
  const re=/(<script id="coach-app" type="application\/json">)([\s\S]*?)(<\/script>)/;
  assert(re.test(s));return s.replace(re,(_,a,b,c)=>{
   let js=JSON.parse(b);
   js=exact(js,"document.body.classList.remove('momentum-home');document.body.classList.add('momentum-module');navs();","document.body.classList.toggle('momentum-home',id==='home');document.body.classList.toggle('momentum-module',id!=='home');navs();");
   return a+JSON.stringify(js).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+c;
  });
 });
 edit('approved-client.html',s=>{
  const re=/(<script id="app" type="application\/json">)([\s\S]*?)(<\/script>)/;
  assert(re.test(s));return s.replace(re,(_,a,b,c)=>{
   let js=JSON.parse(b);
   js=exact(js,"return nativeRoute(id==='home'?'clients':id);","const result=nativeRoute(id==='home'?'clients':id);if(id==='home'){selected='home';document.body.classList.add('momentum-home');document.body.classList.remove('momentum-module');navs();const hd=document.querySelector('#main > .official-module-head');if(hd&&typeof brandMarkup==='function'){hd.className='head';hd.innerHTML='<div class=\"mobilebrand\">'+brandMarkup()+'</div><button type=\"button\" class=\"search\" data-route=\"clients\">Open your profile</button><div class=\"profile\"><button type=\"button\" class=\"iconbtn\" data-route=\"messages\" aria-label=\"Notifications\">♧</button><button type=\"button\" class=\"iconbtn\" data-help aria-label=\"Help\">?</button></div>';if(typeof brandHome==='function')brandHome();if(typeof fInstallControls==='function')fInstallControls();}}return result;");
   return a+JSON.stringify(js).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+c;
  });
 });
}
