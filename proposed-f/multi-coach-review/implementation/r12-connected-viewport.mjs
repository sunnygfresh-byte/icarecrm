import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

export function connectViewport(directory){
  const edit=(file,fn)=>{
    const path=join(directory,file);
    writeFileSync(path,fn(readFileSync(path,'utf8')));
  };
  const exact=(s,a,b)=>{
    assert.equal(s.split(a).length,2,'Connected shell anchor changed: '+a);
    return s.replace(a,()=>b);
  };
  for(const name of ['scoped-coach.html','approved-client.html']){
    edit(name,s=>{
      s=exact(s,"const [w,h]=$('device').value.split(',').map(Number),mode=",
        "const w=document.documentElement.clientWidth,h=Math.max(480,innerHeight),mode=");
      s=exact(s,'const z=actual?1:Math.min(1,(vp.clientWidth-(innerWidth>800?16:0))/w);','const z=1;');
      s=exact(s,"window.addEventListener('resize',fit);",
        "let betaWidth=document.documentElement.clientWidth,betaResize=0;window.addEventListener('resize',()=>{cancelAnimationFrame(betaResize);betaResize=requestAnimationFrame(()=>{const next=document.documentElement.clientWidth;if(next!==betaWidth){betaWidth=next;draw();}});});");
      return exact(s,'</head>',
        '<style>#stage{padding:0;margin:0}.panel{padding:0;border:0}.viewport{padding:0;margin:0;overflow:hidden}.scaled{max-width:100%}iframe{display:block}</style></head>');
    });
  }
  edit('scoped-coach.html',html=>{
    const coachApp=/(<script id="coach-app" type="application\/json">)([\s\S]*?)(<\/script>)/;
    assert.equal([...html.matchAll(new RegExp(coachApp.source,'g'))].length,1);
    return html.replace(coachApp,(_,open,payload,close)=>{
      let inner=JSON.parse(payload);
      const css='<style>body[data-scoped-route="training"] #main form label:has(>select),body[data-scoped-route="training"] #main form select{box-sizing:border-box;min-inline-size:0;max-inline-size:100%}@media(max-width:767px){body[data-scoped-route="training"] #main form label:has(>select),body[data-scoped-route="training"] #main form select{inline-size:100%}}</style>';
      inner=exact(inner,'</head>',css+'</head>');
      const option=[
        "const workoutTitle=w.title||'Workout '+(select.options.length+1);",
        "const compact=window.matchMedia('(max-width: 767px)').matches;",
        'const chars=Array.from(workoutTitle);',
        "const caption=compact&&chars.length>26?chars.slice(0,25).join('')+'…':workoutTitle;",
        "const option=node('option',caption);option.title=workoutTitle;",
        "option.setAttribute('aria-label',workoutTitle);option.value=w.id;select.append(option);"
      ].join('');
      inner=exact(inner,"const option=node('option',w.title||w.id);option.value=w.id;select.append(option);",option);
      return open+JSON.stringify(inner).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')+close;
    });
  });
  edit('harness.css',s=>s+'\niframe{height:100dvh;min-height:480px}body,main,#protected,#workspace{min-width:0}input,select,textarea{max-width:100%}body:has(#approved[src]){margin:0}body:has(#approved[src]) main>h1{display:none}body:has(#approved[src]) #status,body:has(#approved[src]) #signout{margin:8px 16px}\n');
  // The original harness embeds a fixed-height, inline-width Coach iframe; the shell measures its actual viewport.
  edit('coach.html',s=>{
    s=exact(s,'style="width:100%;height:1000px;border:0"','style="width:100%;height:100dvh;min-height:480px;border:0"');
    s=exact(s,'<title>iCare V4 | Isolated sync test</title>','<title>iCare Fitness · Coach portal</title>');
    s=exact(s,'<p><strong>Multi-coach review · fictional data only. Select a verified roster client and open Proposal F.</strong> Media disabled. Do not enter personal information.</p>','<p>Synthetic beta workspace. Use an approved test account.</p>');
    const mobileAvailableWidth='@media(max-width:767px){body:has(#scopedCoach:not([hidden])) :is(main,section,form,fieldset,div,label,select,input,textarea,button,pre,p){min-inline-size:0;max-inline-size:100%;overflow-wrap:anywhere}}';
    return exact(s,'</style>',
      '\nbody:has(#scopedCoach:not([hidden])){padding:0}body:has(#scopedCoach:not([hidden])) main{max-width:none}body:has(#scopedCoach:not([hidden])) main>h1,body:has(#scopedCoach:not([hidden])) main>p:first-of-type{display:none}body:has(#scopedCoach:not([hidden])) :is(#status,#logout,#identity,#target,#client,#openScopedCoach){margin:8px 16px;max-width:calc(100% - 32px)}body:has(#scopedCoach:not([hidden])) #protected{padding:0;margin:0;border:0}#rows{overflow-wrap:anywhere;display:none}'+mobileAvailableWidth+'</style>');
  });
  edit('client.html',s=>exact(s,'<title>Isolated Proposal F profile integration</title>','<title>iCare Fitness · Client portal</title>'));
}

