// Shared fictional client data; kept only in the comparison window's memory.
(() => {
 const bus=parent.parent.r12Local;if(!bus)return;
 const keys=['done','sets','weight','checkin','energy','sleep','nutrition','water','meal','review','goal','day','reflection','pain','sessionLog','appointment'];
 const snapshot=()=>Object.fromEntries(keys.filter(k=>Object.hasOwn(data,k)).map(k=>[k,JSON.parse(JSON.stringify(data[k]))]));
 if(bus.client){for(const k of keys)if(Object.hasOwn(bus.client,k))data[k]=JSON.parse(JSON.stringify(bus.client[k]));}
 data.messages=JSON.parse(JSON.stringify(bus.messages));
 data.review=bus.reviewed;
 const originalRender=render;
 let last=JSON.stringify([data.checkin,data.energy,data.reflection,data.pain]);
 render=function(...args){const current=JSON.stringify([data.checkin,data.energy,data.reflection,data.pain]);if(current!==last&&data.checkin){bus.reviewed=false;last=current;}data.review=bus.reviewed;bus.client=snapshot();bus.messages=JSON.parse(JSON.stringify(data.messages));return originalRender(...args)};
 render();
})();
