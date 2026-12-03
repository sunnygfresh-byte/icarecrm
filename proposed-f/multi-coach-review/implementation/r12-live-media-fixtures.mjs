import {deflateSync} from 'node:zlib';
import {randomBytes} from 'node:crypto';
const crc32=b=>{let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;};
function chunk(type,data){
 const tag=Buffer.from(type),length=Buffer.alloc(4),crc=Buffer.alloc(4);
 length.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(Buffer.concat([tag,data])));
 return Buffer.concat([length,tag,data,crc]);
}
export function syntheticFiles(nonce=randomBytes(12).toString('hex')){
 if(!/^[a-f0-9]{24}$/.test(nonce))throw Error('Invalid fixture nonce');
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(1,0);ihdr.writeUInt32BE(1,4);ihdr[8]=8;ihdr[9]=2;
 const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('tEXt',Buffer.from('Comment\0Synthetic '+nonce)),chunk('IDAT',deflateSync(Buffer.from([0,140,110,90]))),chunk('IEND',Buffer.alloc(0))]);
 let pdf='%PDF-1.4\n% Synthetic '+nonce+'\n';
 const content='BT /F1 12 Tf 20 40 Td (Synthetic beta media test) Tj ET\n';
 const objs=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 80] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+Buffer.byteLength(content)+' >>\nstream\n'+content+'endstream'];
 const offsets=[0];objs.forEach((o,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});
 const xref=Buffer.byteLength(pdf);pdf+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 return [{kind:'client-photo',mime:'image/png',bytes:png,upload:'uploadPhotos',read:'viewPhotos'},{kind:'client-document',mime:'application/pdf',bytes:Buffer.from(pdf),upload:'uploadDocuments',read:'viewResources'}];
}
