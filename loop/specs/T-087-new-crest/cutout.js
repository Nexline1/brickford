// Cut the painted checkerboard out of the owner's crest: flood-fill from the border over
// low-saturation mid-grey pixels, then un-blend the 1-2px fringe against the navy outline.
const { chromium } = require('playwright'); const fs=require('fs');
(async()=>{const [src,out,prev]=process.argv.slice(2);const b=await chromium.launch();const p=await b.newPage();
const d='data:image/webp;base64,'+fs.readFileSync(src).toString('base64');
const res=await p.evaluate(async d=>{const i=new Image();i.src=d;await i.decode();const W=i.width,H=i.height;
const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');x.drawImage(i,0,0);
const im=x.getImageData(0,0,W,H),D=im.data;const lum=k=>.299*D[k]+.587*D[k+1]+.114*D[k+2];
const sat=k=>Math.max(D[k],D[k+1],D[k+2])-Math.min(D[k],D[k+1],D[k+2]);
const isBg=n=>{const k=n*4,l=lum(k);return sat(k)<16&&l>118&&l<228};
const bg=new Uint8Array(W*H),q=[];
for(let X=0;X<W;X++){q.push(X,(H-1)*W+X)}for(let Y=0;Y<H;Y++){q.push(Y*W,Y*W+W-1)}
while(q.length){const n=q.pop();if(bg[n]||!isBg(n))continue;bg[n]=1;const X=n%W,Y=(n/W)|0;if(X>0)q.push(n-1);if(X<W-1)q.push(n+1);if(Y>0)q.push(n-W);if(Y<H-1)q.push(n+W);}
let minX=W,minY=H,maxX=0,maxY=0;const NAVY=[16,26,46];
for(let n=0;n<W*H;n++){const k=n*4;if(bg[n]){D[k+3]=0;continue}
 const X=n%W,Y=(n/W)|0;const nb=(X>0&&bg[n-1])||(X<W-1&&bg[n+1])||(Y>0&&bg[n-W])||(Y<H-1&&bg[n+W]);
 if(nb&&sat(k)<24){const l=lum(k);const a=Math.max(0,Math.min(1,(175-l)/(175-28)));D[k+3]=Math.round(a*255);D[k]=NAVY[0];D[k+1]=NAVY[1];D[k+2]=NAVY[2];}
 if(D[k+3]>0){minX=Math.min(minX,X);maxX=Math.max(maxX,X);minY=Math.min(minY,Y);maxY=Math.max(maxY,Y);}}
x.putImageData(im,0,0);const pad=4;const cw=maxX-minX+1+2*pad,chh=maxY-minY+1+2*pad;
const o=document.createElement('canvas');o.width=cw;o.height=chh;o.getContext('2d').drawImage(c,minX-pad,minY-pad,cw,chh,0,0,cw,chh);
return {png:o.toDataURL('image/png'),box:[minX,minY,maxX,maxY],cw,chh}},d);
fs.writeFileSync(out,Buffer.from(res.png.split(',')[1],'base64'));console.log(JSON.stringify({box:res.box,w:res.cw,h:res.chh}));
// preview: on black, on midnight, on white
const u='data:image/png;base64,'+fs.readFileSync(out).toString('base64');
await p.setViewportSize({width:1500,height:420});
await p.setContent(`<body style="margin:0;display:flex">${['#000','#12141c','#fff'].map(c=>`<div style="background:${c};width:500px;height:420px;display:grid;place-items:center"><img src="${u}" style="width:460px"></div>`).join('')}</body>`);
await p.screenshot({path:prev});
// zoomed edge check
await p.setViewportSize({width:600,height:300});
await p.setContent(`<body style="margin:0;background:#000"><img src="${u}" style="width:3000px;margin:-150px 0 0 -100px;image-rendering:pixelated"></body>`);
await p.screenshot({path:prev.replace('.png','-zoom.png')});
await b.close();})();
