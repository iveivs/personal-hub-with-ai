// Generate matching opaque PNG icons without third-party tooling or font files.
import {mkdir,writeFile} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
const target=new URL('../dist/icons/',import.meta.url);
await mkdir(target,{recursive:true});
const palette=[[23,36,56],[226,237,248],[129,196,181]];
const rect=(x,y,l,t)=>{const dx=Math.max(l+18-x,0,x-(l+104-18)),dy=Math.max(t+18-y,0,y-(t+104-18));return x>=l&&x<=l+104&&y>=t&&y<=t+104&&dx*dx+dy*dy<=18*18;};
function distance(x,y,ax,ay,bx,by){
 const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)));
 return (x-ax-t*dx)**2+(y-ay-t*dy)**2;
}
function color(x,y){
 if(rect(x,y,274,274))return distance(x,y,296,326,316,346)<=49||distance(x,y,316,346,352,307)<=49?palette[0]:palette[2];
 if(rect(x,y,134,134)||rect(x,y,274,134)||rect(x,y,134,274))return palette[1];
 return palette[0];
}
function crc32(data){let crc=0xffffffff;for(const byte of data){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function chunk(name,data){const payload=Buffer.concat([Buffer.from(name),data]),header=Buffer.alloc(4),crc=Buffer.alloc(4);header.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(payload));return Buffer.concat([header,payload,crc]);}
function png(size){
 const stride=size*3+1,raw=Buffer.alloc(size*stride);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const sum=[0,0,0];for(const oy of [0.25,0.75])for(const ox of [0.25,0.75]){
   const c=color((x+ox)*512/size,(y+oy)*512/size);for(let i=0;i<3;i++)sum[i]+=c[i];
  }
  for(let i=0;i<3;i++)raw[y*stride+1+x*3+i]=Math.round(sum[i]/4);
 }
 const header=Buffer.alloc(13);header.writeUInt32BE(size,0);header.writeUInt32BE(size,4);header[8]=8;header[9]=2;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]);
}
for(const size of [180,192,512])await writeFile(new URL(size===180?'apple-touch-icon.png':'icon-'+size+'.png',target),png(size));
