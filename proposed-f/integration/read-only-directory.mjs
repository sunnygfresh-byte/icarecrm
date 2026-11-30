// Review-only projection. Not imported by any Pages route or comparison preview.
// Reuse directory structure from legacy contactCard/contactsView; exact approved CSS
// and role/device/theme parity must be verified separately against the locked archive.
// Input must come only from the verified, coach-scoped reader. No fallback or writes.
import {renderAvatar} from './client-profile-page.mjs';
export function renderReadOnlyDirectory(rows, options=null, avatars=null) {
  if (!Array.isArray(rows) || rows.length>10000) throw Error('Invalid roster');
  const ids=new Set(), statuses=new Set(['Lead','Onboarding','Active','Paused','Completed']);
  const escapeText=s=>s.replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
  const cards=rows.map(r=>{
    if(!r||typeof r.id!=='string'||! /^[A-Za-z0-9_-]{1,100}$/.test(r.id)||['__proto__','constructor','prototype'].includes(r.id)||ids.has(r.id)||typeof r.name!=='string'||!r.name.trim()||typeof r.program!=='string'||!statuses.has(r.status))throw Error('Invalid roster record');
    ids.add(r.id);
    const ref=options?.references?.get(r.id); if(options&&(!/^[a-f0-9]{64}$/.test(ref||'')||!['light','dark'].includes(options.mode)))throw Error('Invalid profile reference');
    return {id:r.id,name:r.name,program:r.program,status:r.status,ref};
  }).sort((a,b)=>a.name.localeCompare(b.name)).map(r=>
    `<article class="panel contact-card"><div class="contact-head">${avatars?renderAvatar(avatars.get(r.id),r.name):''}<div><h3>${options?`<a class="ws-client-link" href="/api/auth?directory=${options.mode}&amp;profiles=1&amp;profile=${r.ref}">${escapeText(r.name)}</a>`:`<span class="ws-client-link">${escapeText(r.name)}</span>`}</h3><p class="muted smalltext">${escapeText(r.program||'No program')}</p></div></div><div class="chips"><span class="pill">${escapeText(r.status)}</span></div></article>`
  );
  return `<section class="contacts-directory" aria-label="Client directory, read only"><div class="titleline"><div><div class="eyebrow">Contacts</div><h2>Client directory</h2><p class="muted">${options?'Select a client to open their read-only profile.':'Read-only workspace review. Editing and other client modules are not enabled here.'}</p></div></div><p id="contactCount" class="muted smalltext">${cards.length} of ${cards.length} contacts</p><div class="contact-grid" id="contactResults">${cards.join('')||'<p class="muted">No clients in the saved workspace.</p>'}</div></section>`;
}

// Attach only to a trusted, already-rendered approved directory container.
// Preserve the actual root/grid nodes so their inherited theme and runtime classes survive.
// This helper is staged for synthetic review, never mounted in the editable live demo.
export function mountReadOnlyDirectory(root, rows) {
  if(!root?.matches('.contacts-directory'))throw Error('Approved directory not found');
  const grid=root.querySelector(':scope > .contact-grid');
  if(!grid)throw Error('Approved contact grid not found');
  const doc=root.ownerDocument, template=doc.createElement('template');
  template.innerHTML=renderReadOnlyDirectory(rows);
  const next=template.content.firstElementChild, nextGrid=next.querySelector(':scope > .contact-grid');
  if(!nextGrid)throw Error('Invalid directory projection');
  // Keep root and grid theme attributes; only replace the obsolete children.
  const children=[...next.children].map(el=>el===nextGrid?grid:el);
  grid.replaceChildren(...nextGrid.childNodes);
  root.replaceChildren(...children);
  root.setAttribute('aria-label','Client directory, read only');
  return root;
}
