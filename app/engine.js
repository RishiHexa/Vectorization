// Auto-extracted from app/index.html: the vectorization engine (no DOM dependencies).
function curveTurn(px,py,NB0,NB1,sharp,deg2,i){if(sharp[i]||!deg2[i])return 0;const a=NB0[i],b=NB1[i];
 const ux=px[i]-px[a],uy=py[i]-py[a],vx=px[b]-px[i],vy=py[b]-py[i],ca=Math.abs(ux*vy-uy*vx),cb=ux*vx+uy*vy;if(ca===0&&cb===0)return 0;let r;
 if(cb>=0){r=(cb-ca)/(cb+ca);return 0.1963*r*r*r-0.9817*r+0.7853981634;}r=(cb+ca)/(ca-cb);return 0.1963*r*r*r-0.9817*r+2.3561944902;}
function optimizeCurves(px,py,p0x,p0y,NB0,NB1,sharp,deg2,free,IT,progress){
 // Kopf-Lischinski 3.4: per node E = sum |curvature| (turning of the quadratic B-spline) + |p-p0|^4, random-walk relaxation
 let seed=987654;
 function rand(){seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;}
 function energy(i){const dx=px[i]-p0x[i],dy=py[i]-p0y[i],d2=dx*dx+dy*dy;
  return curveTurn(px,py,NB0,NB1,sharp,deg2,i)+curveTurn(px,py,NB0,NB1,sharp,deg2,NB0[i])+curveTurn(px,py,NB0,NB1,sharp,deg2,NB1[i])+d2*d2;}
 for(let it=0;it<IT;it++){if(it%5===0)progress(0.62+0.25*it/Math.max(1,IT),"Optimising curves ("+it+"/"+IT+")");
  const rad=0.5*(1-it/IT)+0.05;
  // sweep in traced (spatially coherent) order, alternating direction: same relaxation, cache-friendly
  const fw=(it&1)===0,nF=free.length;
  for(let q=0;q<nF;q++){const i=free[fw?q:nF-1-q],ox=px[i],oy=py[i];let be=energy(i),bx=ox,by=oy;
   const mx=(px[NB0[i]]+px[NB1[i]])/2,my=(py[NB0[i]]+py[NB1[i]])/2;
   for(let t=0;t<8;t++){if(t===0){px[i]=mx;py[i]=my;}else if(t===1){px[i]=(ox+mx)/2;py[i]=(oy+my)/2;}else{px[i]=ox+(rand()*2-1)*rad;py[i]=oy+(rand()*2-1)*rad;}
    const e=energy(i);if(e<be){be=e;bx=px[i];by=py[i];}}
   px[i]=bx;py[i]=by;}}}
function vectorize(img, opt, progress){
"use strict";
const W0=img.width,H0=img.height,src=img.data,t0=Date.now();
let seed=1234567;
function rand(){seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^(seed>>>15),1|seed);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296;}
function s2l(c){c/=255;return c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4);}
function l2s(c){c=c<=0.0031308?12.92*c:1.055*Math.pow(Math.max(c,0),1/2.4)-0.055;return Math.max(0,Math.min(255,Math.round(c*255)));}
function rgb2lab(r,g,b){r=s2l(r);g=s2l(g);b=s2l(b);
 const x=(r*0.4124+g*0.3576+b*0.1805)/0.95047,y=r*0.2126+g*0.7152+b*0.0722,z=(r*0.0193+g*0.1192+b*0.9505)/1.08883;
 const f=t=>t>0.008856?Math.cbrt(t):7.787*t+16/116;const fx=f(x),fy=f(y),fz=f(z);return [116*fy-16,500*(fx-fy),200*(fy-fz)];}
function lab2rgb(L,a,b){const fy=(L+16)/116,fx=fy+a/500,fz=fy-b/200;const fi=t=>{const t3=t*t*t;return t3>0.008856?t3:(t-16/116)/7.787;};
 const x=fi(fx)*0.95047,y=fi(fy),z=fi(fz)*1.08883;
 return [l2s(x*3.2406-y*1.5372-z*0.4986),l2s(-x*0.9689+y*1.8758+z*0.0415),l2s(x*0.0557-y*0.2040+z*1.0570)];}

// ---------- 0. prepare ----------
let DOWN=Math.max(1,opt.down);
let w=Math.max(4,Math.round(W0/DOWN)),h=Math.max(4,Math.round(H0/DOWN));
while(w*h>1700000){DOWN*=1.1;w=Math.max(4,Math.round(W0/DOWN));h=Math.max(4,Math.round(H0/DOWN));}
progress(0.04,"Shrinking image");
const N0=W0*H0,R0=new Uint8Array(N0),G0=new Uint8Array(N0),B0=new Uint8Array(N0);
for(let i=0;i<N0;i++){const a=src[4*i+3]/255,k=255*(1-a);R0[i]=src[4*i]*a+k;G0[i]=src[4*i+1]*a+k;B0[i]=src[4*i+2]*a+k;}
const n=w*h,acc=new Float64Array(n*3),cnt=new Float64Array(n);
for(let y=0;y<H0;y++){const ty=Math.min(h-1,Math.floor(y*h/H0));for(let x=0;x<W0;x++){const t=ty*w+Math.min(w-1,Math.floor(x*w/W0)),i=y*W0+x;acc[3*t]+=R0[i];acc[3*t+1]+=G0[i];acc[3*t+2]+=B0[i];cnt[t]++;}}
if(opt.lines&&DOWN>1.2){ // keep thin dark strokes: a block holding enough stroke pixels takes the stroke colour
 const minY=new Float64Array(n).fill(1e9),Y=i=>0.299*R0[i]+0.587*G0[i]+0.114*B0[i];
 const bx=x=>Math.min(w-1,Math.floor(x*w/W0)),byy=y=>Math.min(h-1,Math.floor(y*h/H0));
 for(let y=0;y<H0;y++){const ty=byy(y);for(let x=0;x<W0;x++){const t=ty*w+bx(x),v=Y(y*W0+x);if(v<minY[t])minY[t]=v;}}
 const dk=new Float64Array(n*4);
 for(let y=0;y<H0;y++){const ty=byy(y);for(let x=0;x<W0;x++){const t=ty*w+bx(x),i=y*W0+x,c=cnt[t],mY=(0.299*acc[3*t]+0.587*acc[3*t+1]+0.114*acc[3*t+2])/c;
  if(Y(i)<(mY+minY[t])/2){dk[4*t]+=R0[i];dk[4*t+1]+=G0[i];dk[4*t+2]+=B0[i];dk[4*t+3]++;}}}
 for(let t=0;t<n;t++){const c=cnt[t];if(!c||!dk[4*t+3])continue;const mY=(0.299*acc[3*t]+0.587*acc[3*t+1]+0.114*acc[3*t+2])/c;
  if(mY-minY[t]>45&&dk[4*t+3]/c>=0.14){const k=c/dk[4*t+3];acc[3*t]=dk[4*t]*k;acc[3*t+1]=dk[4*t+1]*k;acc[3*t+2]=dk[4*t+2]*k;}}}
let lab=new Float32Array(n*3);
for(let t=0;t<n;t++){const c=cnt[t]||1,v=rgb2lab(acc[3*t]/c,acc[3*t+1]/c,acc[3*t+2]/c);lab[3*t]=v[0];lab[3*t+1]=v[1];lab[3*t+2]=v[2];}
const passes=DOWN>1.2?(opt.smooth|0):0;
for(let p=0;p<passes;p++){progress(0.08+p*0.02,"Smoothing");const out=new Float32Array(n*3);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const c=3*(y*w+x);let sw=0,s0=0,s1=0,s2=0;
  for(let dy=-2;dy<=2;dy++){const yy=y+dy;if(yy<0||yy>=h)continue;for(let dx=-2;dx<=2;dx++){const xx=x+dx;if(xx<0||xx>=w)continue;
   const q=3*(yy*w+xx),d0=lab[q]-lab[c],d1=lab[q+1]-lab[c+1],d2=lab[q+2]-lab[c+2];
   const g=Math.exp(-(dx*dx+dy*dy)/8-(d0*d0+d1*d1+d2*d2)/180);sw+=g;s0+=g*lab[q];s1+=g*lab[q+1];s2+=g*lab[q+2];}}
  out[c]=s0/sw;out[c+1]=s1/sw;out[c+2]=s2/sw;}
 lab=out;}

// ---------- palette: rarity-weighted k-means ----------
progress(0.16,"Building palette");
const bins=new Map();
for(let t=0;t<n;t++){const key=Math.round(lab[3*t]/2)*1e6+(Math.round(lab[3*t+1]/2)+300)*1000+(Math.round(lab[3*t+2]/2)+300);
 let b=bins.get(key);if(!b){b=[0,0,0,0];bins.set(key,b);}b[0]+=lab[3*t];b[1]+=lab[3*t+1];b[2]+=lab[3*t+2];b[3]++;}
const BV=[...bins.values()],nb=BV.length,bx=new Float64Array(nb*3),bw=new Float64Array(nb);
BV.forEach((b,i)=>{bx[3*i]=b[0]/b[3];bx[3*i+1]=b[1]/b[3];bx[3*i+2]=b[2]/b[3];bw[i]=Math.pow(b[3],opt.rare==null?0.35:opt.rare);});
const K=Math.max(1,Math.min(opt.k,nb)),cent=new Float64Array(K*3),dmin=new Float64Array(nb).fill(Infinity);
const d2c=(i,k)=>{const a=bx[3*i]-cent[3*k],b=bx[3*i+1]-cent[3*k+1],c=bx[3*i+2]-cent[3*k+2];return a*a+b*b+c*c;};
{let tot=0;for(let i=0;i<nb;i++)tot+=bw[i];let r=rand()*tot,i0=0;for(;i0<nb-1;i0++){r-=bw[i0];if(r<=0)break;}cent[0]=bx[3*i0];cent[1]=bx[3*i0+1];cent[2]=bx[3*i0+2];}
for(let k=1;k<K;k++){let tot=0;for(let i=0;i<nb;i++){dmin[i]=Math.min(dmin[i],d2c(i,k-1));tot+=bw[i]*dmin[i];}
 let r=rand()*tot,i0=0;for(;i0<nb-1;i0++){r-=bw[i0]*dmin[i0];if(r<=0)break;}cent[3*k]=bx[3*i0];cent[3*k+1]=bx[3*i0+1];cent[3*k+2]=bx[3*i0+2];}
const asg=new Int32Array(nb);
for(let it=0;it<40;it++){const sm=new Float64Array(K*4);let moved=0;
 for(let i=0;i<nb;i++){let best=0,bd=Infinity;for(let k=0;k<K;k++){const d=d2c(i,k);if(d<bd){bd=d;best=k;}}if(asg[i]!==best)moved++;asg[i]=best;
  sm[4*best]+=bw[i]*bx[3*i];sm[4*best+1]+=bw[i]*bx[3*i+1];sm[4*best+2]+=bw[i]*bx[3*i+2];sm[4*best+3]+=bw[i];}
 for(let k=0;k<K;k++)if(sm[4*k+3]>0){cent[3*k]=sm[4*k]/sm[4*k+3];cent[3*k+1]=sm[4*k+1]/sm[4*k+3];cent[3*k+2]=sm[4*k+2]/sm[4*k+3];}
 if(it>2&&!moved)break;}
let L=new Int32Array(n);
for(let t=0;t<n;t++){let best=0,bd=Infinity;for(let k=0;k<K;k++){const a=(lab[3*t]-cent[3*k])*0.7,b=(lab[3*t+1]-cent[3*k+1])*1.3,c=(lab[3*t+2]-cent[3*k+2])*1.3,d=a*a+b*b+c*c;if(d<bd){bd=d;best=k;}}L[t]=best;}
const pal=[];for(let k=0;k<K;k++)pal.push(lab2rgb(cent[3*k],cent[3*k+1],cent[3*k+2]));

// optional majority filter: removes 1-px anti-aliasing rings in flat art
for(let pass=0;pass<(opt.mode|0);pass++){const L2=L.slice(),cntK=new Int32Array(K);
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){let best=L[y*w+x],bc=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)cntK[L[(y+dy)*w+x+dx]]++;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const l=L[(y+dy)*w+x+dx];if(cntK[l]>bc){bc=cntK[l];best=l;}}
  if(cntK[L[y*w+x]]<=2)L2[y*w+x]=best;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)cntK[L[(y+dy)*w+x+dx]]=0;}
 L=L2;}
// ---------- speck removal ----------
progress(0.24,"Cleaning specks");
const stack=new Int32Array(Math.max(n,16));
function cc8(){const cc=new Int32Array(n).fill(-1),sizes=[];let nc=0;
 for(let p=0;p<n;p++){if(cc[p]>=0)continue;const l=L[p];let sp=0,size=0,x0=1e9,x1=-1,y0=1e9,y1=-1;stack[sp++]=p;cc[p]=nc;
  while(sp){const q=stack[--sp];size++;const qy=(q/w)|0,qx=q-qy*w;if(qx<x0)x0=qx;if(qx>x1)x1=qx;if(qy<y0)y0=qy;if(qy>y1)y1=qy;
   for(let dy=-1;dy<=1;dy++){const yy=qy+dy;if(yy<0||yy>=h)continue;for(let dx=-1;dx<=1;dx++){const xx=qx+dx;if(xx<0||xx>=w)continue;const r=yy*w+xx;if(cc[r]<0&&L[r]===l){cc[r]=nc;stack[sp++]=r;}}}}
  const ext=Math.max(x1-x0,y1-y0)+1;
  // a stroke fragment (long, thin, contrasting) is detail, not a speck
  sizes.push(opt.lines&&ext>=4&&size<=ext*2.2&&ext>=size*0.45?1e9:size);nc++;}
 return {cc,sizes};}
if(opt.minpix>1){for(let it=0;it<6;it++){const {cc,sizes}=cc8(),votes=new Map();
 for(let p=0;p<n;p++){const c=cc[p];if(sizes[c]>=opt.minpix)continue;let m=votes.get(c);if(!m){m=new Map();votes.set(c,m);}
  const y=(p/w)|0,x=p-y*w;for(let dy=-1;dy<=1;dy++){const yy=y+dy;if(yy<0||yy>=h)continue;for(let dx=-1;dx<=1;dx++){const xx=x+dx;if(xx<0||xx>=w)continue;const r=yy*w+xx;if(cc[r]!==c)m.set(L[r],(m.get(L[r])||0)+1);}}}
 if(!votes.size)break;const nl=new Map();let changed=false;
 votes.forEach((m,c)=>{let bl=-1,bv=0;m.forEach((v,l)=>{if(v>bv){bv=v;bl=l;}});if(bl>=0){nl.set(c,bl);changed=true;}});
 if(!changed)break;for(let p=0;p<n;p++){const v=nl.get(cc[p]);if(v!==undefined)L[p]=v;}}}

// ---------- 3.2 similarity graph + crossing resolution ----------
progress(0.32,"Resolving diagonal connections");
const bw1=w-1,d1=new Uint8Array(Math.max(1,(h-1)*bw1)),d2=new Uint8Array(d1.length);
for(let y=0;y<h-1;y++)for(let x=0;x<w-1;x++){const a=L[y*w+x],b=L[y*w+x+1],c=L[(y+1)*w+x],d=L[(y+1)*w+x+1],full=a===b&&a===c&&a===d;
 d1[y*bw1+x]=(!full&&a===d)?1:0;d2[y*bw1+x]=(!full&&b===c)?1:0;}
function nbs(p){const y=(p/w)|0,x=p-y*w,l=L[p],o=[];
 if(y>0&&L[p-w]===l)o.push(p-w);if(y<h-1&&L[p+w]===l)o.push(p+w);if(x>0&&L[p-1]===l)o.push(p-1);if(x<w-1&&L[p+1]===l)o.push(p+1);
 if(y>0&&x>0&&d1[(y-1)*bw1+x-1])o.push(p-w-1);if(y<h-1&&x<w-1&&d1[y*bw1+x])o.push(p+w+1);
 if(y>0&&x<w-1&&d2[(y-1)*bw1+x])o.push(p-w+1);if(y<h-1&&x>0&&d2[y*bw1+x-1])o.push(p+w-1);return o;}
function curveLen(p,q){let len=1;for(const [s,pr] of [[q,p],[p,q]]){let cur=s,pv=pr;while(len<60){const nb=nbs(cur);if(nb.length!==2)break;const nx=nb[0]!==pv?nb[0]:nb[1];if(nx===p||nx===q)break;pv=cur;cur=nx;len++;}}return len;}
function compSize(p,y0,x0){const seen=new Set([p]),st=[p];while(st.length){const c=st.pop();for(const r of nbs(c)){if(seen.has(r))continue;const ry=(r/w)|0,rx=r-ry*w;if(ry>=y0-3&&ry<=y0+4&&rx>=x0-3&&rx<=x0+4){seen.add(r);st.push(r);}}}return seen.size;}
let nconf=0;
for(let y=0;y<h-1;y++)for(let x=0;x<w-1;x++){const bi=y*bw1+x;if(!(d1[bi]&&d2[bi]))continue;nconf++;
 const a1=y*w+x,b1=a1+w+1,a2=a1+1,b2=a1+w;let w1=0,w2=0;
 const c1=curveLen(a1,b1),c2=curveLen(a2,b2);if(c1>c2)w1+=c1-c2;else w2+=c2-c1;
 const s1=compSize(a1,y,x),s2=compSize(a2,y,x);if(s1<s2)w1+=s2-s1;else w2+=s1-s2;
 if(nbs(a1).length===1||nbs(b1).length===1)w1+=5;if(nbs(a2).length===1||nbs(b2).length===1)w2+=5;
 if(w1>w2)d2[bi]=0;else if(w2>w1)d1[bi]=0;else{d1[bi]=0;d2[bi]=0;}}

// ---------- reshaped cells on a quarter-pixel lattice ----------
progress(0.42,"Reshaping pixel cells");
const SUB=w*h>200000?2:4; // quarter-pixel lattice for small images, half-pixel for large ones (memory)
const HS=h*SUB,WS=w*SUB,NS=HS*WS,S=new Int32Array(NS);
for(let r=0;r<HS;r++){const row=((r/SUB)|0)*w;for(let c=0;c<WS;c++)S[r*WS+c]=L[row+((c/SUB)|0)];}
for(let y=0;y<h-1;y++)for(let x=0;x<w-1;x++){const bi=y*bw1+x,cy=(y+1)*SUB,cx=(x+1)*SUB;
 if(d1[bi]){const v=L[y*w+x];S[(cy-1)*WS+cx]=v;S[cy*WS+cx-1]=v;}
 if(d2[bi]){const v=L[y*w+x+1];S[(cy-1)*WS+cx-1]=v;S[cy*WS+cx]=v;}}
const comp=new Int32Array(NS).fill(-1),st4=new Int32Array(NS);let ncomp=0;const regLabel=[];
for(let p=0;p<NS;p++){if(comp[p]>=0)continue;const l=S[p];let sp=0;st4[sp++]=p;comp[p]=ncomp;
 while(sp){const q=st4[--sp],r=(q/WS)|0,c=q-r*WS;
  if(r>0&&comp[q-WS]<0&&S[q-WS]===l){comp[q-WS]=ncomp;st4[sp++]=q-WS;}
  if(r<HS-1&&comp[q+WS]<0&&S[q+WS]===l){comp[q+WS]=ncomp;st4[sp++]=q+WS;}
  if(c>0&&comp[q-1]<0&&S[q-1]===l){comp[q-1]=ncomp;st4[sp++]=q-1;}
  if(c<WS-1&&comp[q+1]<0&&S[q+1]===l){comp[q+1]=ncomp;st4[sp++]=q+1;}}
 regLabel.push(l);ncomp++;}

// ---------- 3.3 planar boundary map ----------
progress(0.5,"Tracing shared boundaries");
const cAt=(r,c)=>(r<0||r>=HS||c<0||c>=WS)?-1:comp[r*WS+c];
const VW=WS+1,NV=(HS+1)*VW,vdiff=new Uint8Array(HS*VW),hdiff=new Uint8Array((HS+1)*WS),deg=new Uint8Array(NV);
const adj=new Set();
for(let r=0;r<HS;r++)for(let c=0;c<=WS;c++){const lf=cAt(r,c-1),rt=cAt(r,c);if(lf===rt)continue;vdiff[r*VW+c]=1;if(lf>=0&&rt>=0)adj.add(lf<rt?lf*ncomp+rt:rt*ncomp+lf);
 const a=r*VW+c;deg[a]++;deg[a+VW]++;}
for(let r=0;r<=HS;r++)for(let c=0;c<WS;c++){const up=cAt(r-1,c),dn=cAt(r,c);if(up===dn)continue;hdiff[r*WS+c]=1;if(up>=0&&dn>=0)adj.add(up<dn?up*ncomp+dn:dn*ncomp+up);
 const a=r*VW+c;deg[a]++;deg[a+1]++;}
const isBorder=v=>{const r=(v/VW)|0,c=v-r*VW;return r===0||r===HS||c===0||c===WS;};
const isCorner=v=>v===0||v===WS||v===HS*VW||v===NV-1;
const isJunction=v=>deg[v]>=3||isCorner(v);
function isTurn(v){const r=(v/VW)|0,c=v-r*VW;
 const up=r>0&&vdiff[(r-1)*VW+c],dn=r<HS&&vdiff[r*VW+c],lf=c>0&&hdiff[r*WS+c-1],rt=c<WS&&hdiff[r*WS+c];return (up||dn)&&(lf||rt);}
// directed boundary edges (region on a fixed side) are derived on the fly: d=0 down,1 up,2 right,3 left
const DR=[1,-1,0,0],DC=[0,0,1,-1];
function edgeReg(v,d){const r=(v/VW)|0,c=v-r*VW;
 if(d===0)return r<HS&&vdiff[r*VW+c]?cAt(r,c-1):-1;
 if(d===1)return r>0&&vdiff[(r-1)*VW+c]?cAt(r-1,c):-1;
 if(d===2)return c<WS&&hdiff[r*WS+c]?cAt(r,c):-1;
 return c>0&&hdiff[r*WS+c-1]?cAt(r-1,c-1):-1;}
const used=new Uint8Array(NV),regionLoops=Array.from({length:ncomp},()=>[]);
for(let v=0;v<NV;v++){if(!deg[v])continue;for(let d0=0;d0<4;d0++){if(used[v]&(1<<d0))continue;const g=edgeReg(v,d0);if(g<0)continue;used[v]|=1<<d0;
 const loop=[v];let prev=v,cur=v+DR[d0]*VW+DC[d0],guard=0;
 while(cur!==v&&guard++<NV){let bd=-1,bt=Infinity;const pr=(prev/VW)|0,pc=prev-pr*VW,cr=(cur/VW)|0,ccl=cur-cr*VW,di0=cr-pr,di1=ccl-pc;
  for(let d=0;d<4;d++){if(used[cur]&(1<<d))continue;if(edgeReg(cur,d)!==g)continue;
   const turn=di0*DC[d]-di1*DR[d];if(turn<bt){bt=turn;bd=d;}}
  if(bd<0)break;used[cur]|=1<<bd;loop.push(cur);prev=cur;cur=cur+DR[bd]*VW+DC[bd];}
 // control points
 let cps=loop.filter(u=>isJunction(u)||isTurn(u)||(isBorder(u)&&deg[u]>=3));
 if(cps.length<3){const step=Math.max(1,Math.floor(loop.length/4));cps=loop.filter((_,i)=>i%step===0);}
 regionLoops[g].push(cps);}}

progress(0.6,"Fitting B-splines");
const cIdx=new Int32Array(NV).fill(-1),PX=[],PY=[],FX=[];
for(const lps of regionLoops)for(const cps of lps)for(const v of cps)if(cIdx[v]<0){cIdx[v]=PX.length;const r=(v/VW)|0,c=v-r*VW;PX.push(c/SUB);PY.push(r/SUB);FX.push(isJunction(v)||isBorder(v)?1:0);}
const NP=PX.length,px=Float64Array.from(PX),py=Float64Array.from(PY),p0x=Float64Array.from(PX),p0y=Float64Array.from(PY),fixed=Uint8Array.from(FX);
const nbr=Array.from({length:NP},()=>[]);
for(const lps of regionLoops)for(const cps of lps){const m=cps.length;for(let i=0;i<m;i++){const a=cIdx[cps[i]],b=cIdx[cps[(i+1)%m]];if(a===b)continue;if(!nbr[a].includes(b))nbr[a].push(b);if(!nbr[b].includes(a))nbr[b].push(a);}}
const deg2=new Uint8Array(NP),NB0=new Int32Array(NP).fill(-1),NB1=new Int32Array(NP).fill(-1),sharp=new Uint8Array(NP);
for(let i=0;i<NP;i++)if(nbr[i].length===2){deg2[i]=1;NB0[i]=nbr[i][0];NB1[i]=nbr[i][1];}
// corner detection: angle between points ~L px away along the curve on each side (robust to staircases);
// keep only the sharpest node of each tip, so serrations and real corners stay crisp
if(opt.pixelCorners){for(let i=0;i<NP;i++){if(fixed[i]||!deg2[i])continue;const a=NB0[i],b=NB1[i];
 const ux=px[a]-px[i],uy=py[a]-py[i],vx=px[b]-px[i],vy=py[b]-py[i],lu=Math.hypot(ux,uy),lv=Math.hypot(vx,vy);
 if(Math.min(lu,lv)>=3&&(ux*vx+uy*vy)/(lu*lv)>-0.2){sharp[i]=1;fixed[i]=1;}}}
const CL=opt.cornerLen||2.6,cosv=new Float64Array(NP).fill(-1);
function walk(i,first){let prev=i,cur=first,len=Math.hypot(px[cur]-px[i],py[cur]-py[i]),guard=0;
 while(len<CL&&deg2[cur]&&guard++<12){const nx=NB0[cur]===prev?NB1[cur]:NB0[cur];len+=Math.hypot(px[nx]-px[cur],py[nx]-py[cur]);prev=cur;cur=nx;}
 return len>=CL*0.8?cur:-1;}
if(!opt.pixelCorners)for(let i=0;i<NP;i++){if(fixed[i]||!deg2[i])continue;const a=walk(i,NB0[i]),b=walk(i,NB1[i]);if(a<0||b<0)continue;
 const ux=px[a]-px[i],uy=py[a]-py[i],vx=px[b]-px[i],vy=py[b]-py[i];cosv[i]=(ux*vx+uy*vy)/(Math.hypot(ux,uy)*Math.hypot(vx,vy));}
for(let i=0;i<NP;i++){if(opt.pixelCorners||cosv[i]<=-0.25)continue; // angle < ~105 deg
 let isMax=true;for(const j of nbr[i])if(cosv[j]>cosv[i]||(cosv[j]===cosv[i]&&j<i)){isMax=false;break;}
 if(isMax){sharp[i]=1;fixed[i]=1;}}

// ---------- 3.4 optimisation: sum|curvature| + |p-p0|^4, random-walk relaxation ----------
function turning(i){return curveTurn(px,py,NB0,NB1,sharp,deg2,i);}
const freeA=[];for(let i=0;i<NP;i++)if(!fixed[i]&&deg2[i])freeA.push(i);
optimizeCurves(px,py,p0x,p0y,NB0,NB1,sharp,deg2,Int32Array.from(freeA),opt.iters|0,progress);

// decimation of near-straight control points (global, so both sides stay identical)
const removed=new Uint8Array(NP);
for(let pass=0;pass<4;pass++){const cand=freeA.filter(i=>{if(removed[i])return false;const a=NB0[i],b=NB1[i];
  return turning(i)<0.22&&Math.min(Math.hypot(px[i]-px[a],py[i]-py[a]),Math.hypot(px[i]-px[b],py[i]-py[b]))<3;});
 const blocked=new Uint8Array(NP);
 for(let j=cand.length-1;j>0;j--){const r=(rand()*(j+1))|0,tmp=cand[j];cand[j]=cand[r];cand[r]=tmp;}
 for(const i of cand){const a=NB0[i],b=NB1[i];if(blocked[i]||blocked[a]||blocked[b]||a===b)continue;
  if(!(deg2[a]||fixed[a])||!(deg2[b]||fixed[b]))continue;
  removed[i]=1;blocked[a]=blocked[b]=1;if(NB0[a]===i)NB0[a]=b;else if(NB1[a]===i)NB1[a]=b;if(NB0[b]===i)NB0[b]=a;else if(NB1[b]===i)NB1[b]=a;}}

// ---------- colours ----------
progress(0.9,"Colouring regions");
const cols=regLabel.map(l=>pal[l].slice());
if(opt.photoCol){const step=Math.max(1,Math.round(Math.sqrt(N0/1.2e6)));
 if(ncomp*768<12e6){const hist=new Uint32Array(ncomp*768),cntR=new Uint32Array(ncomp);
  for(let y=0;y<H0;y+=step){const r=Math.min(HS-1,Math.floor(y*HS/H0));for(let x=0;x<W0;x+=step){const g=comp[r*WS+Math.min(WS-1,Math.floor(x*WS/W0))],i=y*W0+x;
   hist[g*768+R0[i]]++;hist[g*768+256+G0[i]]++;hist[g*768+512+B0[i]]++;cntR[g]++;}}
  const thr=Math.max(3,40/(step*step));
  for(let g=0;g<ncomp;g++){if(cntR[g]<thr)continue;const med=[0,0,0];
   for(let ch=0;ch<3;ch++){let s=0,half=cntR[g]/2,o=g*768+ch*256;for(let v=0;v<256;v++){s+=hist[o+v];if(s>=half){med[ch]=v;break;}}}
   for(let ch=0;ch<3;ch++)cols[g][ch]=Math.round(0.6*med[ch]+0.4*cols[g][ch]);}}}
const hex=c=>"#"+c.map(v=>v.toString(16).padStart(2,"0")).join("");

// ---------- SVG ----------
progress(0.95,"Writing SVG");
const sx=opt.outW/w,sy=opt.outH/h,f=v=>{const r=Math.round(v*10)/10;return String(r);};
const P=i=>f(px[i]*sx)+" "+f(py[i]*sy);
const MP=(i,j)=>f((px[i]+px[j])/2*sx)+" "+f((py[i]+py[j])/2*sy);
function loopPath(cps){const ids=[];for(const v of cps){const i=cIdx[v];if(!removed[i])ids.push(i);}const m=ids.length;if(m<2)return "";
 if(m<3)return "M"+P(ids[0])+"L"+P(ids[1])+"Z";
 const isK=ids.map(i=>!!(fixed[i]||!deg2[i]));const s=isK.indexOf(true);
 if(s<0){let d="M"+MP(ids[m-1],ids[0]);for(let k=0;k<m;k++)d+="Q"+P(ids[k])+" "+MP(ids[k],ids[(k+1)%m]);return d+"Z";}
 let d="M"+P(ids[s]),seg=[ids[s]];
 for(let t=1;t<=m;t++){const k=(s+t)%m;seg.push(ids[k]);
  if(isK[k]||t===m){if(seg.length===2)d+="L"+P(seg[1]);
   else for(let j=1;j<seg.length-1;j++)d+="Q"+P(seg[j])+" "+(j===seg.length-2?P(seg[j+1]):MP(seg[j],seg[j+1]));
   seg=[ids[k]];}}
 return d+"Z";}
const area=new Float64Array(ncomp);for(let p=0;p<NS;p++)area[comp[p]]++;
const order=[...Array(ncomp).keys()].sort((a,b)=>area[b]-area[a]);
const sw=Math.max(0.35,0.22*Math.max(sx,sy)).toFixed(2);
// Paper 3.3/3.5: edges between similar colours are "shading edges"; regions joined by them form one
// smoothly shaded area. Approximated in SVG by a Gaussian blur (sigma ~ 1 source px) clipped to that area,
// so colour diffuses across shading edges but never across contour edges.
const par=[...Array(ncomp).keys()],find=x=>{while(par[x]!==x)x=par[x]=par[par[x]];return x;};
let groups=new Map();
if(opt.soft){const labc=cols.map(c=>rgb2lab(c[0],c[1],c[2])),T=opt.shadeDE||38;
 adj.forEach(k=>{const a=Math.floor(k/ncomp),b=k-a*ncomp,A=labc[a],B=labc[b];
  if(Math.hypot(A[0]-B[0],A[1]-B[1],A[2]-B[2])<=T)par[find(a)]=find(b);});
 for(let g=0;g<ncomp;g++){const r=find(g);if(!groups.has(r))groups.set(r,[]);groups.get(r).push(g);}
 groups=new Map([...groups].filter(([r,m])=>m.length>1));}
const inGroup=new Uint8Array(ncomp);groups.forEach(m=>m.forEach(g=>inGroup[g]=1));
const sig=(Math.max(sx,sy)*(opt.softSigma||0.9)).toFixed(2);
const parts=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+opt.outW+' '+opt.outH+'" width="'+opt.outW+'" height="'+opt.outH+'">'];
if(groups.size)parts.push('<defs><filter id="sb" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="'+sig+'"/></filter></defs>');
parts.push('<rect width="'+opt.outW+'" height="'+opt.outH+'" fill="'+hex(cols[order[0]])+'"/>',
 '<g stroke-width="'+sw+'" stroke-linejoin="round" fill-rule="evenodd" clip-rule="evenodd">');
let kept=0;const has=new Uint8Array(ncomp);
for(const g of order){const d=regionLoops[g].map(loopPath).join("");if(!d)continue;has[g]=1;const c=hex(cols[g]);
 parts.push('<path'+(inGroup[g]?' id="r'+g+'"':'')+' fill="'+c+'" stroke="'+c+'" d="'+d+'"/>');kept++;}
parts.push('</g>');
let gi=0;const rank=new Int32Array(ncomp);order.forEach((g,i)=>rank[g]=i);
groups.forEach(m=>{m=m.filter(g=>has[g]).sort((a,b)=>rank[a]-rank[b]);if(m.length<2)return;const id="c"+(gi++);
 parts.push('<clipPath id="'+id+'" clip-rule="evenodd">'+m.map(g=>'<use href="#r'+g+'"/>').join("")+'</clipPath>',
  '<g clip-path="url(#'+id+')"><g filter="url(#sb)">'+m.map(g=>'<use href="#r'+g+'"/>').join("")+'</g></g>');});
parts.push('</svg>');
let pts=0;for(let i=0;i<NP;i++)if(!removed[i])pts++;
progress(1,"Done");
return {svg:parts.join("\n"),stats:{shaded:gi,regions:kept,points:pts,palette:pal.map(hex),w,h,crossings:nconf,ms:Date.now()-t0}};
}

if(typeof module!=='undefined')module.exports={vectorize};
