/* 游戏陈列馆前端：登录后读 /api/library，把游戏摆成 3D 实体陈列 */
(function(){
"use strict";
const SHELLS=["#26282c","#2f3237","#e3dfd5","#353d48","#26282c"];
const hash=s=>{let k=0;for(const c of s)k=(k*31+c.charCodeAt(0))>>>0;return k};
/* 真实数据：/api/library 返回的一款游戏 → 展厅里用的字段 */
let G=[],ME=null,CC="cn";
const DAY_S=86400;
function fields(a){const pr=a.price,rv=a.reviews,pt=a.playtime;
  return{n:a.name,id:a.appid,h:pt===null?null:Math.round(pt/6)/10,two:Math.round((a.playtime_2weeks||0)/6)/10,
    last:a.last_played?Math.max(0,Math.floor((Date.now()/1000-a.last_played)/DAY_S)):null,
    p:pr?pr.final/100:a.is_free?0:null,o:pr?pr.initial/100:null,d:pr?pr.discount:0,pf:pr?pr.formatted:null,pc:pr?pr.currency:null,
    r:rv&&rv.total?Math.round(rv.positive/rv.total*100):null,rd:rv?rv.score_desc:null,rs:rv?rv.score:null,rev:rv?rv.total:0,
    m:a.metacritic,y:a.release_year,g:a.genres?a.genres.split("、")[0]:"",gs:a.genres||"",dev:a.developers||"",pub:a.publishers||"",desc:a.short_desc||"",
    cover:a.cover,header:a.header,loaded:a.loaded,delisted:a.delisted}}
function mkGame(a){const k=hash(a.name+"#"+a.appid);return Object.assign({k,hu:k%360,pat:k%6,f:(k>>>4)%4,shell:SHELLS[(k>>>2)%5],ach:null,imC:null,imH:null,glow:undefined,imgState:0},fields(a))}

/* ---------- 小工具 ---------- */
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=(v,cur)=>{try{return new Intl.NumberFormat("zh-CN",{style:"currency",currency:cur||"CNY",maximumFractionDigits:v%1?2:0}).format(v)}catch(e){return String(v)}};
const priceTxt=g=>g.p===null?(g.delisted?"已下架":"—"):g.p===0?"免费":(g.pf||money(g.p,g.pc));
/* 评测等级用 Steam 自己的说法，颜色按好评率 */
const tier=g=>{if(g.r===null)return[g.loaded?"暂无评测":"读取中","mid"];const c=g.r>=70?"good":g.r>=40?"mid":"bad";return[g.rd||(g.r+"% 好评"),c]};
const hoursTxt=g=>g.h===null?"未公开":g.h===0?"—":g.h<1?"不到 1 小时":g.h.toLocaleString("zh-CN")+" 小时";
const metaLine=g=>[g.g,g.y].filter(Boolean).join("  ·  ");
const ago=d=>d===null?"还没玩过":d===0?"今天":d<7?d+" 天前":d<30?Math.round(d/7)+" 周前":d<365?Math.round(d/30)+" 个月前":Math.round(d/365)+" 年前";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const sm=t=>t*t*(3-2*t);
const ease=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
const mod=(a,n)=>((a%n)+n)%n;
const UI='Inter,"Noto Sans SC",system-ui,sans-serif';
const FONTS=[{f:'"Archivo Black","Noto Sans SC",sans-serif',w:400},{f:'"Cinzel","Noto Sans SC",serif',w:700},{f:'"DM Serif Display","Noto Sans SC",serif',w:400},{f:'"Space Grotesk","Noto Sans SC",sans-serif',w:700}];
let tt=0;function toast(m){const t=$("toast");t.textContent=m;t.classList.add("on");clearTimeout(tt);tt=setTimeout(()=>t.classList.remove("on"),2600)}

/* ---------- 封面和印刷面：全部用 canvas 现画 ---------- */
function rng(k){let s=k||1;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}}
function cvs(w,h){const c=document.createElement("canvas");c.width=w;c.height=h;return c}
function rr(x,X,Y,W,H,R){x.beginPath();x.moveTo(X+R,Y);x.arcTo(X+W,Y,X+W,Y+H,R);x.arcTo(X+W,Y+H,X,Y+H,R);x.arcTo(X,Y+H,X,Y,R);x.arcTo(X,Y,X+W,Y,R);x.closePath()}
function wrapChars(x,s,w){const out=[];let line="";for(const ch of s){if(x.measureText(line+ch).width>w&&line){out.push(line);line=ch.trim()?ch:""}else line+=ch}if(line)out.push(line);return out}
function fitTitle(x,text,fam,maxW,maxLines,start,min){
  for(let s=start;s>=min;s-=2){x.font=`${fam.w} ${s}px ${fam.f}`;const lines=[];let line="",ok=true;
    for(const w of text.split(" ")){const t=line?line+" "+w:w;if(x.measureText(t).width<=maxW)line=t;else{if(x.measureText(w).width>maxW){ok=false;break}if(line)lines.push(line);line=w}}
    if(line)lines.push(line);if(ok&&lines.length<=maxLines)return{s,lines}}
  x.font=`${fam.w} ${min}px ${fam.f}`;return{s:min,lines:wrapChars(x,text,maxW).slice(0,maxLines)}}
/* 每款游戏一张抽象海报：六种构图，颜色从名字算出来 */
function drawImg(x,img,X,Y,W,H){const s=Math.max(W/img.naturalWidth,H/img.naturalHeight),w=img.naturalWidth*s,h=img.naturalHeight*s;x.drawImage(img,X+(W-w)/2,Y+(H-h)/2,w,h)}
/* 先把图缩成很小再拉大，等于一层模糊，各浏览器都支持 */
function blurFill(x,img,X,Y,W,H){const t=cvs(24,24),tx=t.getContext("2d");drawImg(tx,img,0,0,24,24);x.save();x.imageSmoothingEnabled=true;x.imageSmoothingQuality="high";x.drawImage(t,X-W*.1,Y-H*.1,W*1.2,H*1.2);x.fillStyle="rgba(0,0,0,.35)";x.fillRect(X,Y,W,H);x.restore()}
function drawFit(x,img,X,Y,W,H){const s=Math.min(W/img.naturalWidth,H/img.naturalHeight),w=img.naturalWidth*s,h=img.naturalHeight*s;x.drawImage(img,X+(W-w)/2,Y+(H-h)/2,w,h)}
/* 封面怎么画：竖的地方（光盘盒、光盘）用竖版封面铺满；横的地方（卡带标签）用带游戏名的横版头图，完整放进去，上下空白用它自己的模糊底补上 */
function pickImg(g,W,H){if(H>=W*.95&&g.imC)return["fill",g.imC];if(g.imH)return["fit",g.imH];if(g.imC)return["fit",g.imC];return null}
function hasArt(g,W,H){return !!pickImg(g,W,H)}
function art(x,g,W,H){const p=pickImg(g,W,H);
  if(!p){artBase(x,g,W,H);return}
  if(p[0]==="fill"){drawImg(x,p[1],0,0,W,H);return}
  blurFill(x,p[1],0,0,W,H);x.save();x.shadowColor="rgba(0,0,0,.45)";x.shadowBlur=W*.05;drawFit(x,p[1],0,0,W,H);x.restore()}
function artBase(x,g,W,H){const r=rng(g.k*7+3),h=g.hu,m=Math.min(W,H);
  const c1=`hsl(${h} 40% 13%)`,c2=`hsl(${(h+28)%360} 46% 23%)`,A=`hsl(${h} 76% 60%)`,B=`hsl(${(h+150)%360} 58% 64%)`,L=`hsl(${h} 40% 92%)`;
  let gr=x.createLinearGradient(0,0,W*.4,H);gr.addColorStop(0,c2);gr.addColorStop(1,c1);x.fillStyle=gr;x.fillRect(0,0,W,H);
  x.save();
  if(g.pat===0){const cx=W*(.3+r()*.4),cy=H*.4,R=m*.34,sg=x.createLinearGradient(0,cy-R,0,cy+R);sg.addColorStop(0,B);sg.addColorStop(1,A);
    x.fillStyle=sg;x.beginPath();x.arc(cx,cy,R,0,7);x.fill();x.fillStyle=c1;for(let i=0;i<6;i++)x.fillRect(0,cy+R*(.05+i*.17),W,R*(.02+i*.026))}
  else if(g.pat===1){x.translate(W/2,H*.42);x.rotate(-.5-r()*.3);for(let i=-4;i<=4;i++){x.fillStyle=i%2?A:B;x.globalAlpha=.14+Math.abs(i)%3*.24;x.fillRect(-W*1.5,i*m*.19,W*3,m*.09)}}
  else if(g.pat===2){const cx=r()<.5?0:W,cy=H*r()*.4;x.lineWidth=m*.034;for(let i=1;i<11;i++){x.strokeStyle=i%3===0?A:`rgba(255,255,255,${.05+i*.012})`;x.beginPath();x.arc(cx,cy,i*m*.12,0,7);x.stroke()}}
  else if(g.pat===3){x.fillStyle=L;x.beginPath();x.arc(W*(.2+r()*.6),H*.2,m*.07,0,7);x.fill();
    for(let l=0;l<4;l++){const base=H*(.46+l*.1);x.fillStyle=l===0?B:`hsl(${h} ${38+l*8}% ${44-l*9}%)`;x.beginPath();x.moveTo(0,H);x.lineTo(0,base);let xx=0;
      while(xx<W){const st=W*(.12+r()*.18);x.lineTo(xx+st/2,base-H*(.05+r()*.13));xx+=st;x.lineTo(xx,base-H*r()*.04)}x.lineTo(W,H);x.closePath();x.fill()}}
  else if(g.pat===4){const u=m*.16;for(let i=0;i<8;i++){x.fillStyle=[A,B,L,c2][i%4];x.globalAlpha=.88;
    x.fillRect(Math.floor(r()*W/u)*u,Math.floor(r()*(H*.6)/u)*u,u*(1+Math.floor(r()*3)),u*(1+Math.floor(r()*2)))}}
  else{const fam=FONTS[g.f];x.font=`${fam.w} ${Math.round(m*1.05)}px ${fam.f}`;x.textBaseline="alphabetic";x.globalAlpha=.25;x.fillStyle=B;x.fillText(g.n[0],W*.13,H*.8);x.globalAlpha=.92;x.fillStyle=A;x.fillText(g.n[0],W*.07,H*.75)}
  x.restore();
  gr=x.createLinearGradient(0,H*.42,0,H);gr.addColorStop(0,"rgba(0,0,0,0)");gr.addColorStop(1,"rgba(0,0,0,.66)");x.fillStyle=gr;x.fillRect(0,H*.42,W,H*.58);
  for(let i=0,n=W*H/240;i<n;i++){x.fillStyle=r()<.5?"rgba(255,255,255,.035)":"rgba(0,0,0,.05)";x.fillRect(r()*W,r()*H,1.3,1.3)}}
function coverText(x,g,W,H,P){if(hasArt(g,W,H))return;const s=W/320,fam=FONTS[g.f];x.save();x.textBaseline="alphabetic";x.textAlign="left";
  x.fillStyle="rgba(255,255,255,.78)";x.font=`500 ${Math.round(12*s)}px ${UI}`;x.fillText(metaLine(g),P,P+11*s);
  x.fillStyle="rgba(255,255,255,.62)";x.font=`400 ${Math.round(11*s)}px ${UI}`;x.fillText(g.dev.length>30?g.dev.slice(0,29)+"…":g.dev,P,H-P);
  const ft=fitTitle(x,g.n,fam,W-P*2,3,Math.round(40*s),Math.round(15*s)),lh=ft.s*1.05,base=H-P-20*s;
  x.fillStyle="#fff";x.font=`${fam.w} ${ft.s}px ${fam.f}`;x.shadowColor="rgba(0,0,0,.35)";x.shadowBlur=8*s;
  ft.lines.forEach((l,j)=>x.fillText(l,P,base-(ft.lines.length-1-j)*lh));x.restore()}
const CV={};
function once(key,fn){return CV[key]||(CV[key]=fn())}
function caseCover(g){return once("cc"+g.i,()=>{const W=320,H=445,c=cvs(W,H),x=c.getContext("2d");art(x,g,W,H);coverText(x,g,W,H,24);return c})}
function cartLabel(g){const W=360,H=300,c=cvs(W,H),x=c.getContext("2d");x.save();rr(x,0,0,W,H,18);x.clip();art(x,g,W,H);coverText(x,g,W,H,22);x.restore();return c}
function discFace(g){const S=384,C=S/2,c=cvs(S,S),x=c.getContext("2d"),hr=C*.36;x.save();x.beginPath();x.arc(C,C,C,0,7);x.clip();art(x,g,S,S);
  x.fillStyle="rgba(0,0,0,.28)";x.beginPath();x.arc(C,C,hr+7,0,7);x.fill();
  const hg=x.createRadialGradient(C,C,C*.13,C,C,hr);hg.addColorStop(0,"#9ba2ab");hg.addColorStop(.55,"#dadde2");hg.addColorStop(1,"#c2c7ce");x.fillStyle=hg;x.beginPath();x.arc(C,C,hr,0,7);x.fill();
  x.strokeStyle="rgba(0,0,0,.16)";x.lineWidth=1.5;x.beginPath();x.arc(C,C,C*.22,0,7);x.stroke();
  if(!hasArt(g,S,S)){const fam=FONTS[g.f],ft=fitTitle(x,g.n,fam,S*.6,2,30,13);x.textAlign="center";x.textBaseline="alphabetic";x.fillStyle="#fff";x.font=`${fam.w} ${ft.s}px ${fam.f}`;
  x.shadowColor="rgba(0,0,0,.5)";x.shadowBlur=8;ft.lines.forEach((l,i)=>x.fillText(l,C,C+hr+ft.s*1.3+i*ft.s*1.08));x.shadowBlur=0;
  x.font=`500 12px ${UI}`;x.fillStyle="rgba(255,255,255,.75)";x.fillText(metaLine(g),C,C-hr-16)}
  x.strokeStyle="rgba(255,255,255,.22)";x.lineWidth=3;x.beginPath();x.arc(C,C,C-2,0,7);x.stroke();x.restore();return c}
function spineArt(g){const W=48,H=600,c=cvs(W,H),x=c.getContext("2d"),gr=x.createLinearGradient(0,0,0,H);gr.addColorStop(0,`hsl(${g.hu} 40% 22%)`);gr.addColorStop(1,`hsl(${g.hu} 42% 11%)`);
  x.fillStyle=gr;x.fillRect(0,0,W,H);x.save();x.translate(W/2+1,28);x.rotate(Math.PI/2);const fam=FONTS[g.f],ft=fitTitle(x,g.n,fam,H-96,1,24,11);
  x.font=`${fam.w} ${ft.s}px ${fam.f}`;x.fillStyle="#fff";x.textBaseline="middle";x.fillText(ft.lines[0]||g.n,0,0);x.restore();
  x.fillStyle="rgba(255,255,255,.6)";x.font=`500 12px ${UI}`;x.textAlign="center";x.fillText(g.y?String(g.y):"",W/2,H-18);return c}
/* 二维码编码（字节模式，纠错 M，版本 1–6），只用来在包装背面画商店链接 */
const QR_M=[[0,0,0],[26,10,1],[44,16,1],[70,26,1],[100,18,2],[134,24,2],[172,16,4]];
const GF_EXP=new Uint8Array(512),GF_LOG=new Uint8Array(256);
(()=>{let v=1;for(let i=0;i<255;i++){GF_EXP[i]=v;GF_LOG[v]=i;v<<=1;if(v&256)v^=0x11d}for(let i=255;i<512;i++)GF_EXP[i]=GF_EXP[i-255]})();
const gmul=(a,b)=>a&&b?GF_EXP[GF_LOG[a]+GF_LOG[b]]:0;
function rsEc(data,n){let g=[1];for(let i=0;i<n;i++){const ng=new Array(g.length+1).fill(0);g.forEach((c,j)=>{ng[j]^=c;ng[j+1]^=gmul(c,GF_EXP[i])});g=ng}
  const r=new Array(n).fill(0);for(const d of data){const f=d^r[0];r.shift();r.push(0);if(f)for(let j=0;j<n;j++)r[j]^=gmul(g[j+1],f)}return r}
function qrMatrix(text,forceMask){const bytes=Array.from(unescape(encodeURIComponent(text)),ch=>ch.charCodeAt(0));let v=1;
  while(v<=6&&QR_M[v][0]-QR_M[v][1]*QR_M[v][2]<bytes.length+2)v++;if(v>6)return null;
  const [total,ec,nb]=QR_M[v],dataLen=total-ec*nb,bits=[],put=(val,len)=>{for(let i=len-1;i>=0;i--)bits.push((val>>>i)&1)};
  put(4,4);put(bytes.length,8);bytes.forEach(b=>put(b,8));put(0,Math.min(4,dataLen*8-bits.length));while(bits.length%8)bits.push(0);
  const cw=[];for(let i=0;i<bits.length;i+=8)cw.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));for(let p=0xEC;cw.length<dataLen;p^=0xEC^0x11)cw.push(p);
  const bl=dataLen/nb,blocks=[],ecs=[];for(let b=0;b<nb;b++){const d=cw.slice(b*bl,b*bl+bl);blocks.push(d);ecs.push(rsEc(d,ec))}
  const seq=[];for(let i=0;i<bl;i++)blocks.forEach(d=>seq.push(d[i]));for(let i=0;i<ec;i++)ecs.forEach(e=>seq.push(e[i]));
  const n=v*4+17,mod=[],fn=[];for(let y=0;y<n;y++){mod.push(new Array(n).fill(false));fn.push(new Array(n).fill(false))}
  const set=(x,y,d)=>{mod[y][x]=d;fn[y][x]=true};
  for(let i=0;i<n;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
  const finder=(cx,cy)=>{for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const x=cx+dx,y=cy+dy,d=Math.max(Math.abs(dx),Math.abs(dy));if(x>=0&&x<n&&y>=0&&y<n)set(x,y,d!==2&&d!==4)}};
  finder(3,3);finder(n-4,3);finder(3,n-4);
  if(v>1){const a=n-7;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(a+dx,a+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1)}
  const fmt=m=>{const d=m;let r=d;for(let i=0;i<10;i++)r=(r<<1)^((r>>>9)*0x537);const b=((d<<10)|r)^0x5412,bit=i=>((b>>>i)&1)===1;
    for(let i=0;i<=5;i++)set(8,i,bit(i));set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));for(let i=9;i<15;i++)set(14-i,8,bit(i));
    for(let i=0;i<8;i++)set(n-1-i,8,bit(i));for(let i=8;i<15;i++)set(8,n-15+i,bit(i));set(8,n-8,true)};
  fmt(0);
  let i=0;for(let right=n-1;right>=1;right-=2){if(right===6)right=5;for(let vert=0;vert<n;vert++)for(let j=0;j<2;j++){const x=right-j,up=((right+1)&2)===0,y=up?n-1-vert:vert;
    if(!fn[y][x]&&i<seq.length*8){mod[y][x]=((seq[i>>>3]>>>(7-(i&7)))&1)===1;i++}}}
  const MASK=[(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,(x,y)=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,
    (x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];
  const apply=m=>{for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(!fn[y][x]&&MASK[m](x,y))mod[y][x]=!mod[y][x]};
  const penalty=()=>{let p=0;const line=get=>{for(let a=0;a<n;a++){let run=1;for(let b=1;b<=n;b++){if(b<n&&get(a,b)===get(a,b-1))run++;else{if(run>=5)p+=run-2;run=1}}
      for(let b=0;b+10<n+1;b++){let s="";for(let k=0;k<11&&b+k<n;k++)s+=get(a,b+k)?1:0;if(s==="10111010000"||s==="00001011101")p+=40}}};
    line((a,b)=>mod[a][b]);line((a,b)=>mod[b][a]);let dark=0;
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){if(mod[y][x])dark++;if(x<n-1&&y<n-1){const c=mod[y][x];if(c===mod[y][x+1]&&c===mod[y+1][x]&&c===mod[y+1][x+1])p+=3}}
    return p+Math.floor(Math.abs(dark*20-n*n*10)/(n*n))*10};
  let best=forceMask??0;if(forceMask===undefined){let bp=Infinity;for(let m=0;m<8;m++){apply(m);fmt(m);const s=penalty();if(s<bp){bp=s;best=m}apply(m)}}
  apply(best);fmt(best);return{n,dark:(x,y)=>mod[y][x]}}
function storeUrl(g){return`https://store.steampowered.com/app/${g.id}/`}
/* 在 K 倍画布上按整像素画二维码，四周留白，保证手机能扫 */
function drawQR(x,text,X,Y,S,K){const q=qrMatrix(text);if(!q)return false;const Z=3,tot=q.n+Z*2,m=Math.max(1,Math.floor(S*K/tot)),px=m*tot,ox=Math.round(X*K+(S*K-px)),oy=Math.round(Y*K+(S*K-px));
  x.save();x.setTransform(1,0,0,1,0,0);x.fillStyle="#fff";x.fillRect(ox,oy,px,px);x.fillStyle="#000";
  for(let yy=0;yy<q.n;yy++)for(let xx=0;xx<q.n;xx++)if(q.dark(xx,yy))x.fillRect(ox+(xx+Z)*m,oy+(yy+Z)*m,m,m);x.restore();return true}
function backArt(g,kind){const cart=kind==="cart",W=cart?300:320,H=cart?204:445,P=cart?16:22,K=2,c=cvs(W*K,H*K),x=c.getContext("2d");x.scale(K,K);
  x.fillStyle="#ecebe6";x.fillRect(0,0,W,H);x.fillStyle=`hsl(${g.hu} 60% 45%)`;x.fillRect(0,0,W,5);x.textBaseline="alphabetic";
  const fam=FONTS[g.f],ft=fitTitle(x,g.n,fam,W-P*2,cart?1:2,cart?20:28,12);let y=P;x.fillStyle="#141518";x.font=`${fam.w} ${ft.s}px ${fam.f}`;ft.lines.forEach(l=>{y+=ft.s;x.fillText(l,P,y);y+=ft.s*.12});
  x.fillStyle="#6a6e76";x.font=`400 ${cart?10:12}px ${UI}`;y+=cart?14:20;x.fillText([g.dev,g.y].filter(Boolean).join(" · "),P,y);
  const fs=cart?11:14,lh=fs*1.55;x.fillStyle="#2b2d32";x.font=`400 ${fs}px ${UI}`;y+=lh+2;wrapChars(x,g.desc,W-P*2).slice(0,cart?3:6).forEach(l=>{x.fillText(l,P,y);y+=lh});
  if(!cart){y+=14;const t=tier(g);x.fillStyle=t[1]==="good"?"#1d7a4a":t[1]==="mid"?"#8a6200":"#a8261b";x.font=`600 15px ${UI}`;x.fillText(g.r===null?t[0]:`${t[0]} · ${g.r}%`,P,y);x.fillStyle="#141518";x.font=`600 22px ${UI}`;x.fillText(priceTxt(g),P,y+34)}
  x.fillStyle="#9a9da3";x.font=`400 ${cart?9:10}px ${UI}`;x.fillText("数据来自 Steam · 本站与 Valve 无关",P,H-P*.7);
  const qs=cart?76:104,qy=H-(cart?P*.5:P)-qs;if(drawQR(x,storeUrl(g),W-P-qs,qy,qs,K)){x.fillStyle="#6a6e76";x.font=`400 ${cart?9:11}px ${UI}`;x.fillText("扫码打开 Steam 商店页",P,H-P*.7-(cart?13:16))}
  return c}
function plainBack(kind){const cart=kind==="cart",W=cart?300:320,H=cart?204:445,c=cvs(W,H),x=c.getContext("2d");x.fillStyle=cart?"#e6e5e0":"#17191d";x.fillRect(0,0,W,H);
  x.fillStyle=cart?"rgba(0,0,0,.1)":"rgba(255,255,255,.07)";for(let i=0;i<5;i++)x.fillRect(18,22+i*(cart?22:40),W*(.4+((i*37)%50)/100),cart?7:10);return c}
function gripArt(light){const W=256,H=64,c=cvs(W,H),x=c.getContext("2d"),dk=light?"rgba(0,0,0,.2)":"rgba(0,0,0,.5)",hl=light?"rgba(255,255,255,.55)":"rgba(255,255,255,.1)";
  for(let i=0;i<5;i++){const y=8+i*10;x.fillStyle=dk;x.fillRect(16,y,W-62,4);x.fillStyle=hl;x.fillRect(16,y+4,W-62,1.5)}
  x.fillStyle=light?"rgba(0,0,0,.28)":"rgba(255,255,255,.22)";x.beginPath();x.moveTo(W-30,20);x.lineTo(W-17,32);x.lineTo(W-30,44);x.closePath();x.fill();return c}
function rainbowArt(){const S=512,C=S/2,c=cvs(S,S),x=c.getContext("2d");x.fillStyle="#c4c8ce";x.fillRect(0,0,S,S);
  for(let i=0;i<360;i+=1.5){const a=i*Math.PI/180;x.fillStyle=`hsla(${(i*2)%360},80%,66%,.5)`;x.beginPath();x.moveTo(C,C);x.arc(C,C,C,a,a+.032);x.closePath();x.fill()}
  const rg=x.createRadialGradient(C,C,0,C,C,C);rg.addColorStop(0,"rgba(205,209,214,1)");rg.addColorStop(.35,"rgba(205,209,214,1)");rg.addColorStop(.37,"rgba(205,209,214,.12)");rg.addColorStop(.97,"rgba(205,209,214,0)");rg.addColorStop(.99,"rgba(228,231,235,.9)");
  x.fillStyle=rg;x.fillRect(0,0,S,S);x.strokeStyle="rgba(255,255,255,.06)";x.lineWidth=1;for(let r=C*.38;r<C*.97;r+=3){x.beginPath();x.arc(C,C,r,0,7);x.stroke()}return c}
function silverArt(){const S=256,C=S/2,c=cvs(S,S),x=c.getContext("2d"),g=x.createRadialGradient(C,C,0,C,C,C);g.addColorStop(0,"#aab0b8");g.addColorStop(.4,"#dfe2e6");g.addColorStop(1,"#c7ccd2");x.fillStyle=g;x.fillRect(0,0,S,S);return c}
function trayArt(){const W=256,H=356,c=cvs(W,H),x=c.getContext("2d");x.fillStyle="#111216";x.fillRect(0,0,W,H);const cx=W/2,cy=H/2-H*.066;
  x.strokeStyle="rgba(255,255,255,.07)";x.lineWidth=2;x.beginPath();x.arc(cx,cy,124,0,7);x.stroke();
  x.fillStyle="#1c1e23";x.beginPath();x.arc(cx,cy,30,0,7);x.fill();x.fillStyle="#26282e";x.beginPath();x.arc(cx,cy,14,0,7);x.fill();
  x.fillStyle="rgba(255,255,255,.05)";x.fillRect(W-26,18,10,40);x.fillRect(W-26,H-58,10,40);return c}
function manualArt(){const W=320,H=445,c=cvs(W,H),x=c.getContext("2d");x.fillStyle="#e9e6de";x.fillRect(0,0,W,H);x.fillStyle="#26282d";x.font=`600 18px ${UI}`;x.fillText("操作说明",26,48);
  x.fillStyle="rgba(0,0,0,.1)";for(let i=0;i<12;i++)x.fillRect(26,80+i*24,(W-52)*(.55+((i*41)%45)/100),8);return c}
function shadowArt(){const S=128,C=S/2,c=cvs(S,S),x=c.getContext("2d"),g=x.createRadialGradient(C,C,0,C,C,C);g.addColorStop(0,"rgba(0,0,0,.9)");g.addColorStop(.45,"rgba(0,0,0,.45)");g.addColorStop(1,"rgba(0,0,0,0)");x.fillStyle=g;x.fillRect(0,0,S,S);return c}
function floorArt(){const S=512,C=S/2,c=cvs(S,S),x=c.getContext("2d"),g=x.createRadialGradient(C,C,0,C,C,C);
  g.addColorStop(0,"rgba(20,22,28,.72)");g.addColorStop(.2,"rgba(18,20,26,.82)");g.addColorStop(.5,"rgba(17,19,25,.55)");g.addColorStop(1,"rgba(17,19,25,0)");x.fillStyle=g;x.fillRect(0,0,S,S);return c}
const thumbs={};
function thumb(g){return thumbs[g.i]||(thumbs[g.i]=(()=>{const c=cvs(160,222);c.getContext("2d").drawImage(caseCover(g),0,0,160,222);return c.toDataURL("image/png")})())}

/* ---------- 状态 ---------- */
const S={skin:"cart",lay:"row",filter:"all",F:[],fi:{},pos:0,goal:0,cur:0,insp:false,rx:0,ry:0,sw:0,amp:0,lastRot:-9,open:0,openGoal:0,gl:false};
const FILTERS={all:()=>true,played:g=>g.h>0,sealed:g=>g.h===0,sale:g=>g.d>0};
function setF(){S.F=G.filter(FILTERS[S.filter]).map(g=>g.i);S.fi={};S.F.forEach((gi,j)=>S.fi[gi]=j)}
setF();
/* 尺寸：宽、高、厚，多米诺间距。原点在底面中心，正面朝 +z */
const SK={cart:{w:.86,h:.96,t:.11,dg:.23},disc:{w:1.12,h:1.17,t:.016,dg:.12},case:{w:.92,h:1.28,t:.1,dg:.22}};
const TAN=Math.tan(15*Math.PI/180);
function curIdx(){const n=S.F.length;if(!n)return 0;const r=Math.round(S.pos);return S.lay==="ring"?mod(r,n):clamp(r,0,n-1)}

/* ---------- 3D ---------- */
let T=null,renderer=null,scene,camera,ray,ndc,floor,SW=390,SH=480,last=0,started=false,openT=0;
const items=[],mats={},geo={},AX={},V1={},V2={},Q1={},Q2={},RM={},P={sh:{x:0,z:0,y:0,sx:1,sz:1,o:0}},cg={};
let camP=null,camL=null;
function M(key,fn){return mats[key]||(mats[key]=fn())}
function tex(cv){const t=new T.CanvasTexture(cv);t.encoding=T.sRGBEncoding;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy?renderer.capabilities.getMaxAnisotropy():1);return t}
function lin(c){return new T.Color(c).convertSRGBToLinear()}
function mStd(o){return new T.MeshStandardMaterial(o)}
function mPhy(o){return new T.MeshPhysicalMaterial(o)}
function rrShape(w,h,r,ch){const s=new T.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);
  if(ch){s.lineTo(x+w-ch,y);s.lineTo(x+w,y+ch)}else{s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r)}
  s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s}
function extrude(shape,depth,bv){const core=depth-2*bv,g=new T.ExtrudeGeometry(shape,{depth:core,bevelEnabled:true,bevelThickness:bv,bevelSize:bv,bevelSegments:4,curveSegments:10});g.translate(0,0,-core/2);return g}
function makeEnv(){const pm=new T.PMREMGenerator(renderer),sc=new T.Scene();
  const room=new T.Mesh(new T.BoxGeometry(24,12,24),new T.MeshBasicMaterial({color:0x202226,side:T.BackSide}));room.position.y=5;sc.add(room);
  const pan=(w,h,x,y,z,rx,ry,v)=>{const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:new T.Color(v,v,v)}));m.position.set(x,y,z);m.rotation.set(rx,ry,0);sc.add(m)};
  pan(10,5,0,10.9,0,Math.PI/2,0,5);pan(4,7,-11.9,5,1,0,Math.PI/2,2.6);pan(4,7,11.9,5,-1,0,-Math.PI/2,1.8);pan(14,2.4,0,4,-11.9,0,0,1.3);pan(14,2.4,0,3,11.9,0,Math.PI,.7);
  const rt=pm.fromScene(sc,.035);pm.dispose();return rt.texture}

function initGL(){if(!window.THREE)return false;T=THREE;
  try{renderer=new T.WebGLRenderer({canvas:$("gl"),antialias:true,alpha:true,preserveDrawingBuffer:true,powerPreference:"high-performance"})}catch(e){return false}
  if(!renderer||!renderer.getContext||!renderer.getContext())return false;
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));renderer.outputEncoding=T.sRGBEncoding;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;renderer.setClearColor(0x000000,0);
  scene=new T.Scene();scene.fog=new T.Fog(0x171a21,8,20);camera=new T.PerspectiveCamera(30,1,.1,80);
  AX.x=new T.Vector3(1,0,0);AX.y=new T.Vector3(0,1,0);AX.z=new T.Vector3(0,0,1);
  Object.assign(V1,{v:new T.Vector3()});Object.assign(V2,{v:new T.Vector3()});Q1.q=new T.Quaternion();Q2.q=new T.Quaternion();RM.m=new T.Matrix4().makeScale(1,-1,1);
  P.p=new T.Vector3();P.q=new T.Quaternion();cg.p=new T.Vector3();cg.l=new T.Vector3();camP=new T.Vector3(0,1,6);camL=new T.Vector3(0,.5,0);
  let env=null;try{env=makeEnv();scene.environment=env}catch(e){env=null}
  scene.add(new T.HemisphereLight(0xc8d2e0,0x1a1d24,env?.3:.9));
  const key=new T.DirectionalLight(0xffffff,1);key.position.set(2.5,6,4);scene.add(key);
  const rim=new T.DirectionalLight(0x9fb4ff,.45);rim.position.set(-4,3,-5);scene.add(rim);
  floor=new T.Mesh(new T.PlaneGeometry(36,36),new T.MeshBasicMaterial({map:tex(floorArt()),transparent:true,toneMapped:false}));floor.rotation.x=-Math.PI/2;scene.add(floor);
  geo.shadow=new T.PlaneGeometry(1,1);
  mats.shadow=new T.MeshBasicMaterial({map:tex(shadowArt()),transparent:true,depthWrite:false,toneMapped:false,opacity:.5,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  ray=new T.Raycaster();ndc=new T.Vector2();
  G.forEach(g=>{const it={g,grp:new T.Group(),body:{},p:new T.Vector3(),q:new T.Quaternion(),s:1,vis:false,mir:null,pairs:[],shp:{x:0,z:0,y:0,sx:1,sz:1,o:0},back:{}};
    it.grp.userData.gi=g.i;it.grp.visible=false;scene.add(it.grp);
    const sh=new T.Mesh(geo.shadow,mats.shadow.clone());sh.rotation.order="YXZ";sh.rotation.x=-Math.PI/2;sh.renderOrder=1;sh.visible=false;scene.add(sh);it.sh=sh;items.push(it)});
  applySkin();return true}

/* 卡带：圆角外壳，右下切角，正面贴标签，下方防滑纹，背面贴说明 */
function buildCart(it){const g=it.g,D=SK.cart,o=new T.Group();
  if(!geo.cart){const bs=.012;geo.cart=extrude(rrShape(D.w-2*bs,D.h-2*bs,.05,.09),D.t,bs);geo.label=new T.PlaneGeometry(.72,.6);geo.grip=new T.PlaneGeometry(.46,.12);geo.cartBack=new T.PlaneGeometry(.62,.42)}
  const light=g.shell==="#e3dfd5";
  const body=new T.Mesh(geo.cart,M("s"+g.shell,()=>mPhy({color:lin(g.shell),roughness:.44,metalness:0,clearcoat:.35,clearcoatRoughness:.32})));body.position.y=D.h/2;o.add(body);
  const lab=new T.Mesh(geo.label,mStd({map:tex(cartLabel(g)),roughness:.5,alphaTest:.5}));lab.position.set(0,D.h/2+.11,D.t/2+.0015);o.add(lab);
  const grip=new T.Mesh(geo.grip,M("grip"+light,()=>mStd({map:tex(gripArt(light)),transparent:true,depthWrite:false,roughness:.6})));grip.position.set(0,D.h/2-.34,D.t/2+.0015);o.add(grip);
  const bk=new T.Mesh(geo.cartBack,M("cartBack",()=>mStd({map:tex(plainBack("cart")),roughness:.7})));bk.rotation.y=Math.PI;bk.position.set(0,D.h/2+.08,-D.t/2-.0015);o.add(bk);
  it.back.cart=bk;return o}
function discFrontMat(g){return M("df"+g.i,()=>mPhy({map:tex(discFace(g)),roughness:.32,metalness:.12,clearcoat:.7,clearcoatRoughness:.12}))}
function discMesh(front){const D=SK.disc,R=.56,t=D.t,o=new T.Group();
  if(!geo.discF){geo.discF=new T.RingGeometry(.075,R,96,1);geo.discE=new T.CylinderGeometry(R,R,t,96,1,true).rotateX(Math.PI/2);geo.discH=new T.CylinderGeometry(.075,.075,t,32,1,true).rotateX(Math.PI/2);geo.stand=new T.BoxGeometry(.34,.07,.15)}
  const f=new T.Mesh(geo.discF,front);f.position.z=t/2;o.add(f);
  const b=new T.Mesh(geo.discF,M("rainbow",()=>mPhy({map:tex(rainbowArt()),metalness:1,roughness:.16,envMapIntensity:1.6})));b.rotation.y=Math.PI;b.position.z=-t/2;o.add(b);
  o.add(new T.Mesh(geo.discE,M("discEdge",()=>mStd({color:lin("#c9cdd3"),metalness:.8,roughness:.35}))));
  o.add(new T.Mesh(geo.discH,M("discHole",()=>mStd({color:lin("#aab0b8"),metalness:.6,roughness:.4,side:T.DoubleSide}))));return o}
/* 裸光盘：竖着插在透明小底座上 */
function buildDisc(it){const o=new T.Group(),disk=discMesh(discFrontMat(it.g));disk.position.y=.05+.56;o.add(disk);
  const st=new T.Mesh(geo.stand,M("stand",()=>mPhy({color:0xffffff,transparent:true,opacity:.2,roughness:.06,clearcoat:1,envMapIntensity:1.4,depthWrite:false})));st.position.y=.035;st.renderOrder=2;o.add(st);it.stand=st;return o}
/* 光盘盒：底壳加可以打开的前盖，铰链在左边，里面放着同款光盘 */
function buildCase(it){const g=it.g,D=SK.case,o=new T.Group(),th=D.t/2,W=D.w,H=D.h;
  if(!geo.half){const bs=.006;geo.half=extrude(rrShape(W-2*bs,H-2*bs,.035),th,bs);geo.cover=new T.PlaneGeometry(W-.03,H-.03);geo.spine=new T.PlaneGeometry(D.t,H-.02);geo.inner=new T.PlaneGeometry(W-.07,H-.07)}
  const plastic=M("casePl",()=>mPhy({color:lin("#15171b"),roughness:.34,metalness:0,clearcoat:.9,clearcoatRoughness:.22}));
  const tray=new T.Mesh(geo.half,plastic);tray.position.set(0,H/2,-th/2);o.add(tray);
  const inner=new T.Mesh(geo.inner,M("tray",()=>mStd({map:tex(trayArt()),roughness:.55})));inner.position.set(0,H/2,.0012);o.add(inner);
  it.caseDisc=mPhy({map:M("silverTex",()=>tex(silverArt())),roughness:.3,metalness:.3,clearcoat:.6,clearcoatRoughness:.15});
  const disk=discMesh(it.caseDisc);disk.scale.setScalar(.76);disk.position.set(0,H/2+.08,.0082);o.add(disk);
  const spine=new T.Mesh(geo.spine,mStd({map:tex(spineArt(g)),roughness:.45}));spine.rotation.y=-Math.PI/2;spine.position.set(-W/2-.0012,H/2,0);o.add(spine);
  const bk=new T.Mesh(geo.cover,M("caseBack",()=>mPhy({map:tex(plainBack("case")),roughness:.35,clearcoat:.8,clearcoatRoughness:.2})));bk.rotation.y=Math.PI;bk.position.set(0,H/2,-D.t/2-.0012);o.add(bk);it.back.case=bk;
  const hinge=new T.Group();hinge.position.set(-W/2,H/2,0);o.add(hinge);
  const lid=new T.Mesh(geo.half,plastic);lid.position.set(W/2,0,th/2);hinge.add(lid);
  const cover=new T.Mesh(geo.cover,mPhy({map:tex(caseCover(g)),roughness:.32,clearcoat:1,clearcoatRoughness:.07}));cover.position.set(W/2,0,th+.0012);hinge.add(cover);
  const man=new T.Mesh(geo.cover,M("manual",()=>mStd({map:tex(manualArt()),roughness:.8})));man.rotation.y=Math.PI;man.position.set(W/2,0,-.0012);hinge.add(man);
  it.lid=hinge;return o}
/* 只给拿在手里的那一款画专属背面，省显存 */
function ensureBack(it){if(!it||!S.gl)return;const g=it.g;
  if(S.skin==="cart"&&it.back.cart&&!it.back.cartDone){it.back.cart.material=mStd({map:tex(backArt(g,"cart")),roughness:.6});it.back.cartDone=true}
  if(S.skin==="case"&&it.back.case&&it.caseDisc&&!it.back.caseDone){it.back.case.material=mPhy({map:tex(backArt(g,"case")),roughness:.35,clearcoat:.8,clearcoatRoughness:.2});it.caseDisc.map=discFrontMat(g).map;it.caseDisc.needsUpdate=true;it.back.caseDone=true}}
function body(it,skin){if(!it.body[skin]){const b=skin==="cart"?buildCart(it):skin==="disc"?buildDisc(it):buildCase(it);b.visible=false;it.grp.add(b);it.body[skin]=b}return it.body[skin]}
/* 地面倒影：把当前外观复制一份，每帧沿地面翻转 */
function makeMirror(it,b){if(it.mir)scene.remove(it.mir);const m=b.clone(),root=new T.Group();root.matrixAutoUpdate=false;root.add(m);
  const src=[],dst=[];b.traverse(o=>src.push(o));m.traverse(o=>dst.push(o));it.pairs=src.map((o,i)=>[o,dst[i]]);
  m.traverse(o=>{if(o.material&&o.material.transparent)o.renderOrder=-1});root.visible=false;scene.add(root);it.mir=root}
/* 游戏库可能有上千款：外形只在第一次要显示时才造，封面图也到那时才去拉 */
function ensureBody(it){const b=body(it,S.skin);for(const k in it.body)it.body[k].visible=k===S.skin;makeMirror(it,b);it.mirSkin=S.skin;loadImg(it.g)}
function applySkin(){if(!renderer)return;items.forEach(it=>{for(const k in it.body)it.body[k].visible=false;if(it.mir)it.mir.visible=false;it.mirSkin=null;it.vis=false})}
function disposeTree(o){const keep=new Set(Object.values(mats));o.traverse(m=>{const ms=m.material?[].concat(m.material):[];for(const mt of ms){if(keep.has(mt))continue;if(mt.map&&!keep.has(mt.map))mt.map.dispose();mt.dispose()}})}
/* 封面图到了或数据更新了：丢掉这款已经画好的贴图，下一帧重画 */
function release(g){delete CV["cc"+g.i];const df=mats["df"+g.i];delete mats["df"+g.i];const it=items[g.i];
  if(it){for(const k in it.body){it.grp.remove(it.body[k]);disposeTree(it.body[k])}if(df){if(df.map)df.map.dispose();df.dispose()}
    if(it.mir){scene.remove(it.mir);it.mir=null}it.body={};it.back={};it.pairs=[];it.mirSkin=null;it.stand=null;it.lid=null;it.caseDisc=null;hideIt(it)}}
function invalidate(g){release(g);delete thumbs[g.i];if(!S.gl&&!$("gridv").hidden)renderGrid()}
/* 滑远了的游戏把贴图还给显卡，库再大显存也不会一直涨 */
let sweepT=0;
function sweep(now){if(now-sweepT<2000)return;sweepT=now;const n=S.F.length;
  for(const it of items){if(it.vis||!Object.keys(it.body).length)continue;const j=S.fi[it.g.i];
    let d=j===undefined?1e9:j-S.pos;if(S.lay==="ring"&&j!==undefined)d-=n*Math.round(d/n);if(Math.abs(d)>30)release(it.g)}}
function loadImg(g){if(g.imgState)return;g.imgState=1;let left=0;
  const one=(u,ok,set)=>{if(!u)return;left++;const im=new Image();im.decoding="async";
    im.onload=()=>{if(im.naturalWidth>=16&&ok(im)){set(im);invalidate(g);if(g===curGame())setGlow(g)}if(!--left)g.imgState=2};
    im.onerror=()=>{if(!--left)g.imgState=2};im.src=u};
  one(g.cover,im=>im.naturalHeight>im.naturalWidth*1.2,im=>g.imC=im);
  one(g.header,im=>im.naturalWidth>=im.naturalHeight,im=>g.imH=im);
  if(!left)g.imgState=2}
/* 背景跟着当前这款游戏的封面换颜色 */
function curGame(){return S.F.length?G[S.F[S.cur]]:null}
function glowOf(g){if(g.glow!==undefined)return g.glow;const im=g.imC||g.imH;if(!im)return null;
  try{const c=cvs(16,16),x=c.getContext("2d");x.drawImage(im,0,0,16,16);const d=x.getImageData(0,0,16,16).data;let r=0,gg=0,b=0,w=0;
    for(let i=0;i<d.length;i+=4){const R=d[i],Gc=d[i+1],B=d[i+2],mx=Math.max(R,Gc,B),mn=Math.min(R,Gc,B),sat=mx?(mx-mn)/mx:0,k=.15+sat*sat*(mx/255);r+=R*k;gg+=Gc*k;b+=B*k;w+=k}
    const f=v=>Math.round(v/w);g.glow=`rgb(${f(r)} ${f(gg)} ${f(b)})`}catch(e){g.glow=null}return g.glow}
function setGlow(g){const c=g&&glowOf(g);document.documentElement.style.setProperty("--glow",c||"#3b4252")}
function resize(){const st=$("stage");SW=st.clientWidth||390;SH=st.clientHeight||480;if(!renderer)return;renderer.setSize(SW,SH,false);camera.aspect=SW/SH;camera.updateProjectionMatrix()}
function fitD(wn,hn){return Math.max(hn/(2*TAN),wn/(2*TAN*camera.aspect))}
function ringSlots(n){return Math.max(1,Math.min(n,14))}
function ringR(n,D){const s=ringSlots(n);return s<3?1.6:Math.max(1.6,(D.w+.22)/(2*Math.sin(Math.PI/s)))}
function camGoal(D){const h=D.h,f=scene.fog;
  if(S.lay==="row"){const C=D.w*.8+.1,d=clamp(fitD(2*C+D.w*.7,h*1.9),3,10);cg.p.set(0,h*.55+d*.13,d);cg.l.set(0,h*.46,0);f.near=d+2;f.far=d+12}
  else if(S.lay==="ring"){const R=ringR(S.F.length,D),d=clamp(fitD(D.w*2.7,h*2.2),3.4,11);cg.p.set(0,h*1.1+d*.3,d);cg.l.set(0,h*.38,-R*.45);f.near=d+R*.6;f.far=d+2*R+7}
  else{const d=clamp(fitD(D.w*1.8+.6,h*2.25),3.2,11);cg.l.set(h*.3,h*.5,.05);cg.p.set(cg.l.x-.76*d,cg.l.y+.43*d,cg.l.z+.49*d);f.near=d+1;f.far=d+9}}
function shp(o,x,z,y,sx,sz,op){const s=o.sh;s.x=x;s.z=z;s.y=y;s.sx=sx;s.sz=sz;s.o=op}
/* 横排：中间那款正对你，两边的侧过去排成一排 */
function poseRow(d,D,o){const s=Math.sign(d),a=Math.abs(d),t=sm(Math.min(a,1)),C=D.w*.8+.1,K=D.w*.28;
  const x=s*(t*C+Math.max(0,a-1)*K),z=-t*.55-Math.max(0,a-1)*.04,ry=-s*t*.85;
  o.p.set(x,0,z);o.q.setFromAxisAngle(AX.y,ry);o.s=1;o.vis=a<=6.5;o.mir=a<=4.5;shp(o,x,z,ry,D.w*1.1,D.t+.32,.55)}
/* 环形：最多 14 个位置围成一圈，多出来的从圈背后淡入淡出 */
function poseRing(d,D,n,o){const s=ringSlots(n),R=ringR(n,D),a=d*2*Math.PI/s,sc=n>s?sm(clamp(s/2-Math.abs(d),0,1)):1;
  const x=R*Math.sin(a),z=R*Math.cos(a)-R;o.p.set(x,0,z);o.q.setFromAxisAngle(AX.y,a);o.s=sc;o.vis=sc>.01;o.mir=Math.abs(a)<1.4;shp(o,x,z,a,D.w*1.1,D.t+.32,.5*sc)}
/* 多米诺：前面翻过的一片片靠在一起，当前这款立起来、往上抬一点 */
function poseDom(d,D,o){const TH=Math.acos(Math.min(.98,(D.t+.012)/D.dg)),lean=TH*sm(clamp(-d,0,1)),up=sm(clamp(1-Math.abs(d)*1.8,0,1)),px=d*D.dg-D.t/2;
  /* 所有片都朝同一个方向、互相平行，当前这片只往上抬，不转，免得和旁边的穿插 */
  Q1.q.setFromAxisAngle(AX.z,lean);Q2.q.setFromAxisAngle(AX.y,-Math.PI/2);o.q.multiplyQuaternions(Q1.q,Q2.q);
  const sc=d<-2.5?sm(clamp(d+3.5,0,1)):1;
  V1.v.set(D.t/2,0,0).applyQuaternion(Q1.q);o.p.set(px+V1.v.x,V1.v.y+up*D.h*(S.skin==="disc"?.36:.22),V1.v.z);o.s=sc;o.vis=d>-3.5&&d<11;o.mir=d>-2&&d<6;
  const sl=Math.sin(lean);shp(o,px+D.t/2-sl*D.h*.45,0,0,D.t+.25+sl*D.h*.85,D.w*1.05,.45*(1-up*.6)*sc)}
/* 拿近看：放到镜头正前方，慢慢左右晃，可以拖着转 */
function poseInsp(D,o){const op=ease(S.open),isCase=S.skin==="case",wE=D.w*(isCase?1+op*1.02:1),dI=Math.max(D.h*1.6/(2*TAN),wE*1.3/(2*TAN*camera.aspect));
  V1.v.set(0,0,-1).applyQuaternion(camera.quaternion);
  Q1.q.setFromAxisAngle(AX.y,S.ry+Math.sin(S.sw*.7)*.55);Q2.q.setFromAxisAngle(AX.x,S.rx);o.q.copy(camera.quaternion).multiply(Q1.q).multiply(Q2.q);
  V2.v.set(isCase?-op*D.w*.5:0,D.h/2,0).applyQuaternion(o.q);o.p.copy(camP).addScaledVector(V1.v,dI).sub(V2.v);o.s=1;o.vis=true;o.mir=false;shp(o,o.p.x,o.p.z,0,1,1,0)}
function hideIt(it){if(!it.vis&&!it.grp.visible&&!it.sh.visible)return;it.vis=false;it.grp.visible=false;it.sh.visible=false;if(it.mir)it.mir.visible=false}
function apply(it,o,k,isCur){if(!o.vis){hideIt(it);return}
  if(it.mirSkin!==S.skin)ensureBody(it);
  if(!it.vis||it.p.distanceToSquared(o.p)>16){it.p.copy(o.p);it.q.copy(o.q);it.s=o.s;Object.assign(it.shp,o.sh)}
  else{it.p.lerp(o.p,k);it.q.slerp(o.q,k);it.s+=(o.s-it.s)*k;for(const key in o.sh)it.shp[key]+=(o.sh[key]-it.shp[key])*k}
  it.vis=true;if(it.stand)it.stand.visible=S.lay!=="domino"&&!(S.insp&&isCur);if(it.lid)it.lid.rotation.y=isCur?-2.45*ease(S.open):0;
  const g=it.grp;g.visible=true;g.position.copy(it.p);g.quaternion.copy(it.q);g.scale.setScalar(Math.max(.001,it.s));g.updateMatrixWorld(true);
  const sh=it.sh,sp=it.shp;sh.visible=sp.o>.01;if(sh.visible){sh.position.set(sp.x,.003,sp.z);sh.rotation.y=sp.y;sh.scale.set(sp.sx*it.s,sp.sz*it.s,1);sh.material.opacity=sp.o}
  const m=it.mir;m.visible=o.mir&&!(S.insp&&isCur);
  if(m.visible){for(const pr of it.pairs){pr[1].position.copy(pr[0].position);pr[1].quaternion.copy(pr[0].quaternion);pr[1].scale.copy(pr[0].scale);pr[1].visible=pr[0].visible}
    m.matrix.multiplyMatrices(RM.m,g.matrixWorld);m.matrixWorldNeedsUpdate=true}}
function layout(dt){const n=S.F.length,D=SK[S.skin],k=1-Math.exp(-dt*13),kc=started?1-Math.exp(-dt*6):1;started=true;
  camGoal(D);camP.lerp(cg.p,kc);camL.lerp(cg.l,kc);camera.position.copy(camP);camera.lookAt(camL);camera.updateMatrixWorld();
  floor.position.set(camL.x,0,camL.z);
  S.amp+=((S.insp&&performance.now()/1000-S.lastRot>2.5?1:0)-S.amp)*(1-Math.exp(-dt*2));S.sw+=dt*S.amp;
  S.open+=(S.openGoal-S.open)*(1-Math.exp(-dt*4.5));
  for(const it of items){const j=S.fi[it.g.i];if(j===undefined||!n){hideIt(it);continue}
    let d=j-S.pos;if(S.lay==="ring")d-=n*Math.round(d/n);const isCur=j===S.cur;
    if(S.insp&&isCur)poseInsp(D,P);else if(S.lay==="row")poseRow(d,D,P);else if(S.lay==="ring")poseRing(d,D,n,P);else poseDom(d,D,P);
    apply(it,P,k,isCur)}}
function physics(dt){const n=S.F.length;if(!n)return;
  if(!drag.on){S.pos+=(S.goal-S.pos)*(1-Math.exp(-dt*7.5));if(Math.abs(S.goal-S.pos)<5e-4)S.pos=S.goal}
  const c=curIdx();if(c!==S.cur){S.cur=c;if(S.insp)exitInspect();updateCap()}}
function frame(now){const t=now/1000,dt=Math.min(.05,last?t-last:.016);last=t;
  if(S.gl){physics(dt);layout(dt);renderer.render(scene,camera);sweep(now)}
  requestAnimationFrame(frame)}

/* ---------- 交互 ---------- */
const drag={down:false,on:false,x:0,y:0,lx:0,ly:0,ax:null,hist:[]};
function pxu(){return S.lay==="domino"?clamp(SW*.14,46,80):clamp(SW*.31,110,230)}
function visible(o){while(o){if(!o.visible)return false;o=o.parent}return true}
function pick(e){if(!S.gl)return -1;const r=$("gl").getBoundingClientRect(),w=r.width||SW,h=r.height||SH;ndc.set((e.clientX-r.left)/w*2-1,-((e.clientY-r.top)/h)*2+1);ray.setFromCamera(ndc,camera);
  const hits=ray.intersectObjects(items.filter(it=>it.vis).map(it=>it.grp),true);
  for(const hit of hits){if(!visible(hit.object))continue;let o=hit.object;while(o&&o.userData.gi===undefined)o=o.parent;if(o){const j=S.fi[o.userData.gi];if(j!==undefined)return j}}return -1}
function onDown(e){if(!S.gl||(e.button!==undefined&&e.button>0))return;drag.down=true;drag.on=false;drag.ax=null;drag.x=drag.lx=e.clientX;drag.y=drag.ly=e.clientY;drag.hist=[[performance.now(),S.pos]];
  try{$("gl").setPointerCapture(e.pointerId)}catch(_){}}
function onMove(e){if(!drag.down)return;const dx=e.clientX-drag.lx,dy=e.clientY-drag.ly;drag.lx=e.clientX;drag.ly=e.clientY;
  if(!drag.on){const tx=e.clientX-drag.x,ty=e.clientY-drag.y;if(Math.hypot(tx,ty)<7)return;drag.ax=Math.abs(tx)>=Math.abs(ty)?"x":"y";
    if(!S.insp&&drag.ax==="y"){drag.down=false;return}drag.on=true;$("gl").classList.add("grab");hideHint()}
  if(S.insp){S.ry+=dx*.011;S.rx=clamp(S.rx+dy*.007,-1,1);S.lastRot=performance.now()/1000;return}
  S.pos-=dx/pxu();if(S.lay!=="ring")S.pos=clamp(S.pos,-.45,S.F.length-.55);
  const now=performance.now();drag.hist.push([now,S.pos]);while(drag.hist.length>2&&now-drag.hist[0][0]>120)drag.hist.shift()}
function onUp(e){if(!drag.down)return;drag.down=false;$("gl").classList.remove("grab");
  if(!drag.on){if(e.type==="pointerup")tap(pick(e));return}
  drag.on=false;if(S.insp)return;const h=drag.hist,a=h[0],b=h[h.length-1],sec=(b[0]-a[0])/1000,v=sec>0?(b[1]-a[1])/sec:0;
  let goal=Math.round(S.pos+clamp(v,-30,30)*.28);if(S.lay!=="ring")goal=clamp(goal,0,S.F.length-1);S.goal=goal}
function tap(j){if(S.insp){if(j===S.cur){if(S.skin==="case")setOpen(S.openGoal?0:1)}else exitInspect();return}
  if(j<0)return;hideHint();if(j===S.cur&&Math.abs(S.pos-S.goal)<.3)enterInspect();else goTo(j)}
function goTo(j){const n=S.F.length;if(!n)return;if(S.lay==="ring"){let d=j-mod(Math.round(S.goal),n);d-=n*Math.round(d/n);S.goal=Math.round(S.goal)+d}else S.goal=j}
function step(s){if(!S.F.length)return;if(S.insp)exitInspect();let g=Math.round(S.goal)+s;if(S.lay!=="ring")g=clamp(g,0,S.F.length-1);S.goal=g;hideHint()}
function enterInspect(){if(!S.gl||!S.F.length||S.insp)return;{const it=items[S.F[S.cur]];if(it&&it.mirSkin!==S.skin)ensureBody(it)}S.insp=true;S.rx=0;S.ry=0;S.sw=0;S.amp=0;S.lastRot=-9;S.open=0;S.openGoal=0;S.goal=Math.round(S.pos);
  ensureBack(items[S.F[S.cur]]);$("stage").classList.add("insp");$("ibar").hidden=false;$("iOpen").hidden=S.skin!=="case";$("iOpen").textContent="打开盒子";
  setHint("拖动转一转 · 点空白处放回去",3500);clearTimeout(openT);if(S.skin==="case")openT=setTimeout(()=>{if(S.insp&&S.skin==="case")setOpen(1)},650)}
function setOpen(v){S.openGoal=v;$("iOpen").textContent=v?"合上":"打开盒子"}
function exitInspect(){if(!S.insp)return;S.insp=false;clearTimeout(openT);S.openGoal=0;$("stage").classList.remove("insp");$("ibar").hidden=true}
let hintT=0;function setHint(txt,ms){const h=$("hint");h.textContent=txt;h.classList.remove("off");clearTimeout(hintT);hintT=setTimeout(hideHint,ms||6000)}
function hideHint(){$("hint").classList.add("off")}

/* ---------- 文字区 ---------- */
function updateCap(){const n=S.F.length;$("empty").hidden=n>0||!S.gl;$("empty").textContent=G.length?"这个筛选下没有游戏":"你的游戏库里还没有游戏";$("cap").style.visibility=n?"visible":"hidden";if(!n)return;
  S.cur=clamp(S.cur,0,n-1);const g=G[S.F[S.cur]],t=tier(g),pad=v=>String(v).padStart(2,"0");
  $("cIdx").textContent=pad(S.cur+1)+" / "+pad(n);$("cTitle").textContent=g.n;
  $("cMeta").textContent=[g.g,g.y,g.h===null?"":!g.h?"还没玩过":g.last===null?"":"最近游玩 "+ago(g.last)].filter(Boolean).join(" · ");
  $("cHours").textContent=hoursTxt(g);
  $("cPrice").innerHTML=esc(priceTxt(g))+(g.d?`<small>-${g.d}%</small>`:"");
  $("cRev").textContent=g.r===null?"—":g.r+"%";$("cRev").className=t[1];$("cRev").title=t[0];setGlow(g)}
function renderGrid(){$("gridv").innerHTML=S.F.length?S.F.map(gi=>{const g=G[gi];return`<button data-gi="${gi}"><img alt="" loading="lazy" src="${esc(g.cover||thumb(g))}"><span>${esc(g.n)}</span></button>`}).join(""):'<p class="nogl">这个筛选下没有游戏</p>'}
let lastFocus=null,detailGi=-1;
function heroSrc(g){return g.imC?g.imC.src:caseCover(g).toDataURL("image/png")}
function openDetail(gi){const g=G[gi],t=tier(g);lastFocus=document.activeElement;detailGi=gi;loadImg(g);
  $("dImg").src=heroSrc(g);$("dImg").alt=g.n+" 的封面";
  $("dEyebrow").textContent=[g.gs.replace(/、/g," / "),g.y?g.y+" 年":""].filter(Boolean).join(" · ");$("dName").textContent=g.n;
  $("dDev").textContent=!g.dev?"":!g.pub||g.dev===g.pub?g.dev:`${g.dev} 开发 · ${g.pub} 发行`;
  $("dPriceH").textContent="商店价格 · "+(CC==="cn"?"国区":CC.toUpperCase()+" 区");
  $("dPrice").innerHTML=g.p===null?`<span class="now">${g.delisted?"已下架或本区不可见":g.loaded?"没有标价":"读取中"}</span>`:g.p===0?'<span class="now">免费开玩</span>':`<span class="now">${esc(priceTxt(g))}</span>${g.d?`<s class="was">${esc(money(g.o,g.pc))}</s><span class="off">-${g.d}%</span>`:""}`;
  $("dTier").textContent=t[0];$("dTier").className=t[1];
  if(g.r===null){$("dRevTxt").textContent="";$("dRevBar").style.width="0"}
  else{const pos=Math.round(g.rev*g.r/100);$("dRevTxt").textContent=`${g.r}% 好评 · 共 ${g.rev.toLocaleString("zh-CN")} 篇，好评 ${pos.toLocaleString("zh-CN")} 篇`;$("dRevBar").style.width=g.r+"%"}
  $("dMc").innerHTML=g.m?`<b style="background:${g.m>=75?"#7ad7a2":g.m>=50?"#e8c46e":"#ff8a7a"}">${g.m}</b>Metacritic 媒体评分`:"这款游戏没有 Metacritic 评分";
  $("dH").textContent=hoursTxt(g);$("dH2").textContent=g.two?g.two+" 小时":"0";$("dLast").textContent=g.last===null&&g.h?"未知":ago(g.last);
  showAch(g);loadAch(g);
  $("dDesc").textContent=g.desc||(g.loaded?"商店里没有简介":"正在从商店读取…");
  $("dInfo").innerHTML=[["开发商",g.dev],["发行商",g.pub],["发行",g.y?g.y+" 年":""],["类型",g.gs],["AppID",String(g.id)]].filter(r=>r[1]).map(([a,b])=>`<dt>${a}</dt><dd>${esc(b)}</dd>`).join("");
  const p=$("detail");p.classList.add("on");p.setAttribute("aria-hidden","false");p.scrollTop=0;$("dBack").focus()}
function showAch(g){const a=g.ach;
  if(!a){$("dAch").textContent="…";$("dAchBar").style.width="0";$("dAchTxt").textContent="正在读取成就";return}
  if(a.err||!a.has_stats){$("dAch").textContent="—";$("dAchBar").style.width="0";$("dAchTxt").textContent=a.err?"成就暂时读不到":"这款游戏没有成就，或你的游戏详情不公开";return}
  const pc=a.total?Math.round(a.unlocked/a.total*100):0;$("dAch").textContent=`${a.unlocked} / ${a.total}`;$("dAchBar").style.width=pc+"%";$("dAchTxt").textContent=a.unlocked?`完成了 ${pc}%`:"还没有解锁成就"}
async function loadAch(g){if(g.ach&&!g.ach.err)return;const r=await api("/api/achievements?appid="+g.id);g.ach=r.ok?r.j:{err:true};if(detailGi===g.i)showAch(g)}
function closeDetail(){const p=$("detail");if(!p.classList.contains("on"))return;detailGi=-1;p.classList.remove("on");p.setAttribute("aria-hidden","true");if(lastFocus&&lastFocus.focus)lastFocus.focus()}

/* ---------- 分享图 ---------- */
function drawShare(){const W=1080,H=1350,cv=cvs(W,H),x=cv.getContext("2d");
  const bg=x.createLinearGradient(0,0,0,H);bg.addColorStop(0,"#1b1f27");bg.addColorStop(1,"#111318");x.fillStyle=bg;x.fillRect(0,0,W,H);
  const P=72,f=(w,s)=>`${w} ${s}px ${UI}`;x.textBaseline="alphabetic";
  x.fillStyle="#f2f2f3";x.font=f(600,58);x.fillText(((ME&&ME.persona)||"我")+" 的收藏",P,P+56);
  const played=G.filter(g=>g.h>0).length,tot=Math.round(G.reduce((s,g)=>s+(g.h||0),0)),val=G.reduce((s,g)=>s+(g.p||0),0),cur=(G.find(g=>g.pc)||{}).pc;
  const parts=[G.length+" 款游戏","玩过 "+played+" 款"];if($("oH").checked&&tot)parts.push("共 "+tot.toLocaleString("zh-CN")+" 小时");
  x.font=f(400,30);x.fillStyle="#8e929b";x.fillText(parts.join("  ·  "),P,P+110);
  const bx=P,by=P+150,bw=W-P*2,bh=690;x.save();rr(x,bx,by,bw,bh,28);x.clip();x.fillStyle="#14171d";x.fillRect(bx,by,bw,bh);
  const glc=$("gl");let used=false;
  if(S.gl&&glc.width>0){try{const sw=glc.width,sh=glc.height,sc=Math.max(bw/sw,bh/sh),dw=sw*sc,dh=sh*sc;x.drawImage(glc,bx+(bw-dw)/2,by+(bh-dh)/2,dw,dh);used=true}catch(e){used=false}}
  if(!used){const pk=G.slice(0,8),cw=(bw-5*24)/4,ch=cw*445/320;pk.forEach((g,k)=>{x.drawImage(caseCover(g),bx+24+(k%4)*(cw+24),by+48+Math.floor(k/4)*(ch+36),cw,ch)})}
  x.restore();x.strokeStyle="rgba(255,255,255,.08)";x.lineWidth=2;rr(x,bx,by,bw,bh,28);x.stroke();
  const g=S.F.length?G[S.F[S.cur]]:G[0];let y=by+bh+76;
  x.fillStyle="#f2f2f3";x.font=f(600,44);x.fillText(g.n.length>28?g.n.slice(0,27)+"…":g.n,P,y);
  x.font=f(400,28);x.fillStyle="#8e929b";x.fillText([g.r===null?"":`${tier(g)[0]} ${g.r}%`,priceTxt(g),$("oH").checked&&g.h?"玩了 "+hoursTxt(g):""].filter(Boolean).join("  ·  "),P,y+48);
  y+=104;const boxes=[["最常玩",G[0].n,$("oH").checked&&G[0].h?hoursTxt(G[0]):""],["好评如潮",G.filter(a=>a.rs===9).length+" 款",""]];
  if($("oV").checked&&val)boxes.unshift(["库存总价值",money(Math.round(val),cur),"按今天的标价"]);
  const w3=(bw-(boxes.length-1)*20)/boxes.length;boxes.forEach((b,k)=>{const X=P+k*(w3+20);x.fillStyle="rgba(255,255,255,.05)";rr(x,X,y,w3,150,20);x.fill();
    x.fillStyle="#8e929b";x.font=f(400,24);x.fillText(b[0],X+26,y+44);x.fillStyle="#f2f2f3";x.font=f(600,36);
    let s=b[1];while(x.measureText(s).width>w3-52&&s.length>2)s=s.slice(0,-2)+"…";x.fillText(s,X+26,y+94);if(b[2]){x.fillStyle="#5f636c";x.font=f(400,20);x.fillText(b[2],X+26,y+128)}});
  x.font=f(400,22);x.fillStyle="#5f636c";x.fillText("数据来自 Steam · 本站与 Valve 和 Steam 无关",P,H-50);
  return cv.toDataURL("image/png")}
async function showShare(){try{await Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,800))])}catch(e){}$("shot").innerHTML=`<img alt="分享图预览" src="${drawShare()}">`}

/* ---------- 控件 ---------- */
function seg(id,fn){$(id).addEventListener("click",e=>{const b=e.target.closest("button");if(!b||b.disabled)return;$(id).querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",String(x===b)));fn(b.dataset.v)})}
function setSkin(v){if(v===S.skin)return;exitInspect();S.skin=v;applySkin()}
function setLayout(v){if(v===S.lay)return;exitInspect();const c=S.cur;S.lay=v;S.pos=S.goal=c;S.cur=c;setHint(v==="domino"?"左右拖动，像翻唱片一样一片片翻过去":v==="ring"?"左右拖动转圈":"左右拖动浏览 · 点中间那款拿近看",4000)}
function setFilter(v){S.filter=v;const curGi=S.F.length?S.F[S.cur]:-1;setF();const keep=S.fi[curGi];exitInspect();S.cur=keep!==undefined?keep:0;S.pos=S.goal=S.cur;updateCap();if(!S.gl)renderGrid()}
seg("skin",setSkin);seg("lay",setLayout);$("filter").addEventListener("change",e=>setFilter(e.target.value));
$("prev").addEventListener("click",()=>step(-1));$("next").addEventListener("click",()=>step(1));
$("iOpen").addEventListener("click",()=>setOpen(S.openGoal?0:1));$("iBack").addEventListener("click",exitInspect);
$("iMore").addEventListener("click",()=>{if(S.F.length)openDetail(S.F[S.cur])});
$("cMore").addEventListener("click",()=>{if(S.F.length)openDetail(S.F[S.cur])});
$("dBack").addEventListener("click",closeDetail);
$("dSteam").addEventListener("click",()=>{if(detailGi>=0)window.open(`https://store.steampowered.com/app/${G[detailGi].id}/`,"_blank","noopener")});
$("gridv").addEventListener("error",e=>{const im=e.target;if(im.tagName!=="IMG"||im.dataset.fb)return;im.dataset.fb="1";const b=im.closest("button[data-gi]");if(b)im.src=thumb(G[+b.dataset.gi])},true);
$("gridv").addEventListener("click",e=>{const b=e.target.closest("button[data-gi]");if(!b)return;const gi=+b.dataset.gi;S.cur=S.fi[gi];updateCap();openDetail(gi)});
$("share").addEventListener("click",()=>{$("shot").innerHTML='<p class="note">正在画…</p>';$("ovShare").classList.add("on");$("shClose").focus();showShare()});
$("shClose").addEventListener("click",()=>$("ovShare").classList.remove("on"));
$("ovShare").addEventListener("click",e=>{if(e.target===$("ovShare"))$("ovShare").classList.remove("on")});
["oH","oV"].forEach(id=>$(id).addEventListener("change",showShare));
const glc=$("gl");glc.addEventListener("pointerdown",onDown);glc.addEventListener("pointermove",onMove);glc.addEventListener("pointerup",onUp);glc.addEventListener("pointercancel",onUp);
let wAcc=0;glc.addEventListener("wheel",e=>{if(!S.gl||S.insp)return;if(Math.abs(e.deltaX)<=Math.abs(e.deltaY)&&!e.shiftKey)return;e.preventDefault();
  wAcc+=e.shiftKey&&!e.deltaX?e.deltaY:e.deltaX;if(Math.abs(wAcc)>40){step(Math.sign(wAcc));wAcc=0}},{passive:false});
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"){if($("ovShare").classList.contains("on"))$("ovShare").classList.remove("on");else if($("detail").classList.contains("on"))closeDetail();else exitInspect();return}
  if(document.activeElement!==$("stage")||!S.F.length||!S.gl)return;
  if(e.key==="ArrowRight"){e.preventDefault();step(1)}else if(e.key==="ArrowLeft"){e.preventDefault();step(-1)}
  else if(e.key==="Enter"||e.key===" "){e.preventDefault();if(S.insp)openDetail(S.F[S.cur]);else enterInspect()}});
window.addEventListener("resize",resize);
if(window.ResizeObserver)new ResizeObserver(resize).observe($("stage"));

/* ---------- 启动 ---------- */
/* ---------- 启动：登录、同步、拉游戏库 ---------- */
async function api(path,opt){try{const r=await fetch(path,Object.assign({credentials:"same-origin"},opt||{}));let j=null;try{j=await r.json()}catch(e){}return{status:r.status,ok:r.ok,j}}catch(e){return{status:0,ok:false,j:null}}}
function screen(id){["login","priv","boot"].forEach(k=>$(k).hidden=k!==id);$("app").hidden=id!==null}
function setUser(){$("hTitle").textContent=(ME.persona||"我")+" 的收藏";const a=$("ava");a.textContent=(ME.persona||"?").slice(0,1);
  if(ME.avatar){const im=new Image();im.alt="";im.onload=()=>{a.textContent="";a.appendChild(im)};im.src=ME.avatar}}
function setSub(pending){const n=G.length,pl=G.filter(g=>g.h>0).length;
  $("sub").textContent=`${n.toLocaleString("zh-CN")} 款游戏 · 玩过 ${pl.toLocaleString("zh-CN")} 款`+(pending?` · 正在补价格和评分，还差 ${pending} 款`:"")}
async function doSync(){const r=await api("/api/sync",{method:"POST"});
  if(r.status===429){toast(`刚同步过，${Math.ceil(((r.j&&r.j.retry_after)||60)/60)} 分钟后再试`);return false}
  if(!r.ok){toast("Steam 暂时连不上，过一会儿再试");return false}return true}
let started3d=false,pollT=0,pollUntil=0;
async function loadLibrary(){const r=await api("/api/library");
  if(r.status===401){screen("login");return}
  if(!r.ok||!r.j){$("bootMsg").textContent="读取游戏库失败，刷新一下再试";return}
  const L=r.j;CC=L.cc||"cn";
  if(!L.synced){if(await doSync())return loadLibrary();$("bootMsg").textContent="还没能读到你的游戏库";return}
  if(!L.visible){screen("priv");return}
  if(!started3d){
    G=L.games.map(mkGame).sort((x,y)=>(y.h||0)-(x.h||0)||x.n.localeCompare(y.n));G.forEach((g,i)=>g.i=i);setF();
    screen(null);setSub(L.pending);started3d=true;
    await fontsReady;start()}
  else{const by=new Map(L.games.map(a=>[a.appid,a]));let changed=false;
    for(const g of G){const a=by.get(g.id);if(!a)continue;const was=g.loaded;Object.assign(g,fields(a));if(g.loaded!==was){changed=true;invalidate(g)}}
    if(changed){if(S.filter==="sale"){setF();S.cur=clamp(S.cur,0,Math.max(0,S.F.length-1))}updateCap();if(detailGi>=0&&G[detailGi].loaded)openDetail(detailGi)}
    setSub(L.pending)}
  clearTimeout(pollT);if(L.pending>0&&Date.now()<pollUntil)pollT=setTimeout(()=>{if(document.hidden){pollT=setTimeout(loadLibrary,6000);return}loadLibrary()},6000)}
async function boot(){const q=new URLSearchParams(location.search),err=q.get("login_error");if(err){history.replaceState(null,"","/");$("loginErr").hidden=false}
  const me=await api("/api/me");
  if(me.status===401){screen("login");return}
  if(!me.ok||!me.j){$("bootMsg").textContent="服务暂时不可用，刷新一下再试";return}
  ME=me.j;setUser();pollUntil=Date.now()+20*60000;
  if(!ME.library)$("bootMsg").textContent="第一次进来，正在从 Steam 读你的游戏库…";
  await loadLibrary()}
/* 菜单 */
$("ava").addEventListener("click",e=>{e.stopPropagation();const m=$("menu");m.hidden=!m.hidden});
document.addEventListener("click",e=>{if(!$("menu").hidden&&!e.target.closest("#menu"))$("menu").hidden=true});
$("mSync").addEventListener("click",async()=>{$("menu").hidden=true;toast("正在同步…");if(await doSync())location.reload()});
async function logout(){await api("/auth/logout",{method:"POST"});location.href="/"}
$("mLogout").addEventListener("click",logout);$("pLogout").addEventListener("click",logout);
$("mDelete").addEventListener("click",async()=>{$("menu").hidden=true;if(!confirm("删除后，你的登录、游戏库和成就记录都会从本站清掉，下次登录会重新同步。确定删除吗？"))return;
  const r=await api("/api/me",{method:"DELETE"});if(r.ok)location.href="/";else toast("删除没有成功，再试一次")});
$("pSync").addEventListener("click",async()=>{if(await doSync()){screen("boot");$("bootMsg").textContent="正在重新读取…";loadLibrary()}});
function start(){S.gl=initGL();
  if(!S.gl){$("nogl").hidden=false;$("gl").hidden=true;$("lay").hidden=true;$("hint").hidden=true;$("skin").parentNode.hidden=true;$("prev").hidden=true;$("next").hidden=true;$("stage").style.height="auto";$("gridv").hidden=false;renderGrid()}
  else{$("gl").addEventListener("webglcontextlost",e=>{e.preventDefault();toast("3D 画面中断了，刷新一下就好")});resize();setHint("左右拖动浏览 · 点中间那款拿近看",6000)}
  updateCap();requestAnimationFrame(frame)}
/* 等字体最多 1.5 秒再画封面，免得封面上的字用了替代字体 */
const fontsP=document.fonts&&document.fonts.load?Promise.all(['400 40px "Archivo Black"','700 40px "Cinzel"','400 40px "DM Serif Display"','700 40px "Space Grotesk"','500 20px Inter','700 20px "Noto Sans SC"'].map(f=>document.fonts.load(f,"AZ游戏").catch(()=>0))):Promise.resolve();
const fontsReady=Promise.race([fontsP,new Promise(r=>setTimeout(r,1500))]).catch(()=>0);
boot();
window.__gg={S,get G(){return G},items:()=>items,camera:()=>camera,tap,pick,step,goTo,enterInspect,exitInspect,setLayout,setSkin,layout,physics,invalidate,loadLibrary};
})();
