// Synthetic small-file candidate. Signature checks are not malware scanning.
// No external delivery URLs or rendering of untrusted file contents.
export function uploadInput(input,kind){
 if(!input||Object.getPrototypeOf(input)!==Object.prototype||Object.keys(input).length!==3||!['filename','mime','bytes'].every(k=>Object.hasOwn(input,k)))throw Error('Invalid upload');
 const {filename,mime,bytes}=input;
 if(typeof filename!=='string'||! /^[A-Za-z0-9][A-Za-z0-9_. -]{0,119}$/.test(filename)||!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>128*1024)throw Error('Invalid file');
 const ext=filename.split('.').pop(),ascii=(i,n)=>String.fromCharCode(...bytes.slice(i,i+n)),starts=(...v)=>v.every((x,i)=>bytes[i]===x);
 const ok=kind==='uploadDocument'?mime==='application/pdf'&&ext==='pdf'&&ascii(0,5)==='%PDF-':kind==='uploadPhoto'&&(mime==='image/jpeg'&&['jpg','jpeg'].includes(ext)&&starts(255,216,255)||mime==='image/png'&&ext==='png'&&starts(137,80,78,71,13,10,26,10)||mime==='image/webp'&&ext==='webp'&&ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP');
 if(!ok)throw Error('Unsupported file');
 let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.slice(i,i+8192));
 return {filename,mime,base64:btoa(raw)};
}
export function uploadPermissionInput(d){
 const keys=['uploadPhotos','viewPhotos','uploadDocuments','viewResources'];
 if(!d||Object.getPrototypeOf(d)!==Object.prototype||Object.keys(d).length!==keys.length||keys.some(k=>!Object.hasOwn(d,k)||typeof d[k]!=='boolean'))throw Error('Invalid upload permissions');
 return Object.fromEntries(keys.map(k=>[k,d[k]]));
}
