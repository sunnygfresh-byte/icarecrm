// Only the comparison studio toolbar changes, not either approved portal or its styles.
(() => {
  'use strict';
  const toolbar=document.querySelector('header .tools');
  if(!toolbar)return;
  const link=document.createElement('a');
  link.href='/api/auth';
  link.textContent='Coach session / Sign out';
  link.setAttribute('aria-label','Manage verified coach preview session or sign out');
  toolbar.append(link);
  // Recheck on returning from browser history. No database or network connection here.
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
  window.setTimeout(()=>location.reload(),300000);
})();
