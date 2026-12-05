"""Shared browser route and layout snapshot: no cross-frame handle races."""
ROUTES={"coach":{"home":"home","clients":"clients","training":"training","calendar":"calendar","messages":"messages","progress":"progress","forms":"forms","notes":"notes","backups":"backups"},"client":{"home":"home","clients":"profile","training":"train","calendar":"calendar","messages":"messages","progress":"progress","forms":"checkin","photos":"photos","nutrition":"nutrition"}}
WIDTHS=(1440,1280,1024,768,430,390,360)
EXPECTED_CASES=2*len(WIDTHS)*2*sum(len(r) for r in ROUTES.values())
SNAPSHOT="""a=>{
 try{
  const shell=document.querySelector(a.shell)?.contentDocument;
  if(!shell||shell.querySelector('#route')?.value!==a.route||shell.querySelector('#mode')?.value!==a.mode)return false;
  const outer=shell.querySelector('#stage iframe')?.contentDocument;
  if(!outer?.body)return false;
  const moduleFrame=a.role==='client'?outer.querySelector('#mod'):null;
  const inner=moduleFrame?moduleFrame.contentDocument:outer;
  if(!inner?.body||a.role==='client'&&!moduleFrame)return false;
  if(a.role==='coach'?inner.body.dataset.scopedRoute!==a.expected:inner.body.dataset.icareModule!==a.expected||inner.body.dataset.icareProfile!==a.cid)return false;
  const main=inner.querySelector(a.role==='coach'?'#main':'main');
  if(!main||!main.getClientRects().length||inner.defaultView.getComputedStyle(main).visibility==='hidden')return false;
  if(a.role==='coach'&&inner.body.dataset.scopedClient!==a.cid)return {ok:false,reason:'coach-scope-mismatch'};
  if(a.role==='coach'&&a.route==='home'&&(!main.querySelector('.greeting h1')||!/^Good (morning|afternoon|evening), Coach!$/.test(main.querySelector('.greeting h1').textContent)))return {ok:false,reason:'coach-home-missing'};
  const metrics=d=>({viewport:d.defaultView.innerWidth,overflow:d.documentElement.scrollWidth>d.defaultView.innerWidth+2});
  const i=metrics(inner),o=metrics(outer),top=metrics(document);
  let slot=null,ok;
  if(moduleFrame){
   const e=moduleFrame,r=e.getBoundingClientRect(),p=e.parentElement,c=outer.defaultView.getComputedStyle(p);
   slot={width:e.clientWidth,actual:r.width,left:r.left,right:r.right,parentContent:p.clientWidth-parseFloat(c.paddingLeft)-parseFloat(c.paddingRight),viewport:o.viewport};
   ok=Math.abs(i.viewport-slot.width)<=2&&Math.abs(slot.actual-slot.parentContent)<=4&&slot.left>=-2&&slot.right<=slot.viewport+2&&slot.width>=a.width-(a.width>=1100?360:a.width>800?260:72);
  }else ok=i.viewport>=a.width-24&&i.viewport<=a.width;
  return {inner:i,outer:o,top,slot,ok:ok&&!top.overflow&&!o.overflow&&!i.overflow&&o.viewport>=a.width-24&&o.viewport<=a.width};
 }catch{return false;}
}"""
def check_route(page,shell,role,route,mode,width,cid):
    # Re-resolve the iframe tree on every animation frame. A reload cannot
    # accidentally mix metrics from different document generations.
    args={"shell":shell,"role":role,"route":route,"mode":mode,"expected":ROUTES[role][route],"width":width,"cid":cid}
    page.frame_locator(shell).locator("#route").select_option(route)
    # A frame may render the expected route before its resize/layout completes.
    # Require two consecutive valid animation-frame snapshots. No assertion is skipped.
    stable="""a=>{const v=("""+SNAPSHOT+""")(a);if(!v||!v.ok){window.__r12Stable=null;return false;}const key=JSON.stringify([a,v]);if(window.__r12Stable===key)return v;window.__r12Stable=key;return false;}"""
    page.evaluate("()=>{window.__r12Stable=null}")
    try:
        return page.wait_for_function(stable,arg=args,timeout=15000,polling="raf").json_value()
    except Exception:
        current=page.evaluate(SNAPSHOT,args)
        raise AssertionError("Route did not settle with valid geometry: "+repr(current)) from None
