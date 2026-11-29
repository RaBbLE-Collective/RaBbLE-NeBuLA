/**
 * high-entropy/body-rig/run.js: moved from RaBbLE-Xperimental (drop 20261013-entity-rig), body unchanged (S358), poles on the palette (S359).
 * `env` stands in for the page: document is the element's shadow root, and timers, listeners and audio stop with it.
 */
export function run({ document, window, requestAnimationFrame, cancelAnimationFrame, addEventListener, removeEventListener, setTimeout, setInterval, clearTimeout, clearInterval, THREE, AudioContext, ResizeObserver, IntersectionObserver, MutationObserver }) {
(function(){
const stage=document.getElementById('stage'), canvas=document.getElementById('c');
if(!window.THREE){ stage.insertAdjacentHTML('beforeend','<div class="err">Three.js did not load, so the entity cannot render here.</div>'); return; }
let renderer;
try{ renderer=new THREE.WebGLRenderer({canvas, antialias:true}); }
catch(e){ stage.insertAdjacentHTML('beforeend','<div class="err">WebGL is unavailable in this browser.</div>'); return; }
renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
renderer.outputEncoding=THREE.sRGBEncoding;

const V3=THREE.Vector3, G=()=>new THREE.Group();
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(32,1,0.1,200);

/* ---------- palette ---------- */
const CYAN=new THREE.Color('#00f5ff'), MAG=new THREE.Color('#ff2d9b');
const colA=CYAN.clone(), colB=MAG.clone();
const inkU={value:new THREE.Color('#17161b')};
const SKY={paper:new THREE.Color('#f6f6f4'), void:new THREE.Color('#0b0b10')};
const FLOOR={paper:new THREE.Color('#2b2b2e'), void:new THREE.Color('#131318')};
const ramp=(()=>{ const d=new Uint8Array([110,110,110,255,185,185,185,255,255,255,255,255]);
  const t=new THREE.DataTexture(d,3,1,THREE.RGBAFormat); t.minFilter=t.magFilter=THREE.NearestFilter; t.needsUpdate=true; return t; })();
function hatchTex(base,ink,step,rx,ry){
  const c=document.createElement('canvas'); c.width=c.height=128; const g=c.getContext('2d');
  g.fillStyle=base; g.fillRect(0,0,128,128); g.strokeStyle=ink; g.lineWidth=1.6; g.globalAlpha=.75;
  for(let i=-128;i<256;i+=step){ g.beginPath(); g.moveTo(i,0); g.lineTo(i+128,128); g.stroke(); g.beginPath(); g.moveTo(i+128,0); g.lineTo(i,128); g.stroke(); }
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rx,ry); t.encoding=THREE.sRGBEncoding; return t;
}
const toon=(hex,map,side)=>new THREE.MeshToonMaterial({color:new THREE.Color(hex), gradientMap:ramp, map:map||null, side:side||THREE.FrontSide});
const M={
  shell:toon('#efede9'), plate:toon('#f8f7f4'), joint:toon('#c4c1bc'), ball:toon('#8f8c8a'), dark:toon('#5f5c5b'),
  bezel:toon('#d9d6d1',null,THREE.DoubleSide), cup:new THREE.MeshBasicMaterial({color:'#121116', side:THREE.DoubleSide}),
  hatch:toon('#ffffff',hatchTex('#cfccc6','#2b2a2e',9,6,1)), vent:toon('#ffffff',hatchTex('#d6d3ce','#3a393e',10,5,4)), hatchCap:toon('#ffffff',hatchTex('#a9a6a1','#2b2a2e',7,3,3)),
  ink:new THREE.MeshBasicMaterial({color:'#17161b'})
};
const outlineCache={};
function outlineMat(th){
  return outlineCache[th]||(outlineCache[th]=new THREE.ShaderMaterial({
    uniforms:{th:{value:th}, col:inkU},
    vertexShader:'uniform float th; void main(){ vec3 p=position+normal*th; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }',
    fragmentShader:'uniform vec3 col; void main(){ gl_FragColor=vec4(col,1.0); }', side:THREE.BackSide }));
}
function part(geo,mat,th){ const m=new THREE.Mesh(geo,mat); if(th) m.add(new THREE.Mesh(geo,outlineMat(th))); return m; }
function inkLoop(pts,r,closed){ return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts,closed,'centripetal'),pts.length*4,r,6,closed),M.ink); }

scene.add(new THREE.HemisphereLight(0xffffff,0x8a8790,0.55));
const key=new THREE.DirectionalLight(0xffffff,0.95); key.position.set(4,8,7); scene.add(key);
const rim=new THREE.DirectionalLight(0xbfe9ff,0.35); rim.position.set(-6,3,-5); scene.add(rim);

/* ================= TORSO ================= */
const root=G(); scene.add(root);
const hover=G(); root.add(hover);
const torso=G(); hover.add(torso);
const prof=[[0,-1.22],[0.9,-1.22],[1.02,-1.12],[1.12,-0.75],[1.24,-0.2],[1.33,0.35],[1.34,0.75],[1.25,1.02],[1.0,1.16],[0.55,1.22],[0,1.22]];
function rAt(y){ y=Math.max(-1.22,Math.min(1.22,y)); for(let i=1;i<prof.length-1;i++){ const a=prof[i],b=prof[i+1]; if(y>=a[1]&&y<=b[1]) return a[0]+(b[0]-a[0])*((y-a[1])/((b[1]-a[1])||1)); } return 0.9; }
torso.add(part(new THREE.LatheGeometry(prof.map(p=>new THREE.Vector2(p[0],p[1])),64),M.shell,0.03));
const surf=(ph,y,off)=>{ const r=rAt(y)*1.015+(off===undefined?0.02:off); return new V3(Math.sin(ph)*r,y,Math.cos(ph)*r); };
{
  const PH=0.95,Y0=-1.13,Y1=1.04;
  const pts=[]; for(let i=0;i<=18;i++){ const y=Y0+(Y1-Y0)*i/18; pts.push(new THREE.Vector2(rAt(y)*1.015+0.012,y)); }
  torso.add(new THREE.Mesh(new THREE.LatheGeometry(pts,32,-PH,PH*2),M.plate));
  const loop=[];
  for(let i=0;i<=10;i++) loop.push(surf(-PH,Y1-(Y1-Y0)*i/10));
  for(let i=1;i<=12;i++) loop.push(surf(-PH+2*PH*i/12,Y0));
  for(let i=1;i<=10;i++) loop.push(surf(PH,Y0+(Y1-Y0)*i/10));
  for(let i=1;i<12;i++) loop.push(surf(PH-2*PH*i/12,Y1));
  torso.add(inkLoop(loop,0.013,true));
  const vs=[]; for(let i=0;i<=6;i++){ const y=Y1+(1.2-Y1)*i/6; vs.push(new V3(0,y,rAt(y)+0.008)); }
  torso.add(inkLoop(vs,0.01,false));
  // back vent panel, so the side and rear views have structure
  const BPH=0.55, BY0=-0.5, BY1=0.6, bp=[];
  for(let i=0;i<=12;i++){ const y=BY0+(BY1-BY0)*i/12; bp.push(new THREE.Vector2(rAt(y)*1.015+0.012,y)); }
  torso.add(new THREE.Mesh(new THREE.LatheGeometry(bp,24,Math.PI-BPH,BPH*2),M.vent));
  const bl=[];
  for(let i=0;i<=8;i++) bl.push(surf(Math.PI-BPH,BY1-(BY1-BY0)*i/8));
  for(let i=1;i<=10;i++) bl.push(surf(Math.PI-BPH+2*BPH*i/10,BY0));
  for(let i=1;i<=8;i++) bl.push(surf(Math.PI+BPH,BY0+(BY1-BY0)*i/8));
  for(let i=1;i<10;i++) bl.push(surf(Math.PI+BPH-2*BPH*i/10,BY1));
  torso.add(inkLoop(bl,0.012,true));
}
{ const cap=new THREE.Mesh(new THREE.CircleGeometry(0.58,40).rotateX(-Math.PI/2),M.hatchCap); cap.position.y=1.226; torso.add(cap);
  const ring=[]; for(let i=0;i<48;i++){ const a=i/48*Math.PI*2; ring.push(new V3(Math.sin(a)*.58,1.228,Math.cos(a)*.58)); } torso.add(inkLoop(ring,0.014,true)); }
{ const s=G(); s.position.copy(surf(0,0.95,0.01)); torso.add(s);
  s.add(part(new THREE.TorusGeometry(0.1,0.025,10,32),M.joint,0.012));
  const lens=new THREE.Mesh(new THREE.SphereGeometry(0.075,20,14),new THREE.MeshStandardMaterial({color:'#1b1a1f',roughness:.15,metalness:.2})); lens.scale.z=.6; s.add(lens);
  const drip=part(new THREE.ConeGeometry(0.035,0.14,12),M.joint,0.01); drip.rotation.z=Math.PI; drip.position.set(0,-0.13,0.01); drip.scale.y=0.75; s.add(drip); }
const nameMat=new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
{ const pts=[]; for(let i=0;i<=8;i++){ const y=0.12+0.8*i/8; pts.push(new THREE.Vector2(rAt(y)*1.015+0.016,y)); }
  torso.add(new THREE.Mesh(new THREE.LatheGeometry(pts,16,-0.93,0.24),nameMat));
  const draw=()=>{ const c=document.createElement('canvas'); c.width=256; c.height=512; const g=c.getContext('2d');
    g.translate(128,256); g.rotate(-Math.PI/2+0.28); g.fillStyle='#2a292e'; g.font='700 92px Kalam, "Comic Neue", cursive';
    g.textAlign='center'; g.textBaseline='middle'; g.fillText('RaBbLE',0,0);
    const t=new THREE.CanvasTexture(c); t.encoding=THREE.sRGBEncoding; nameMat.map=t; nameMat.needsUpdate=true; };
  (document.fonts&&document.fonts.load)?document.fonts.load('700 92px Kalam').then(draw,draw):draw(); }
{ const b=part(new THREE.CylinderGeometry(0.86,0.7,0.2,48),M.joint,0.022); b.position.y=-1.3; torso.add(b);
  const b2=part(new THREE.CylinderGeometry(0.62,0.5,0.1,40),M.dark,0.016); b2.position.y=-1.44; torso.add(b2); }

/* ================= FACE SCREEN, seated in a socket that follows the torso curve ================= */
const FW=512;
const faceCv=document.createElement('canvas'); faceCv.width=faceCv.height=FW;
const fctx=faceCv.getContext('2d');
const faceTex=new THREE.CanvasTexture(faceCv); faceTex.encoding=THREE.sRGBEncoding; faceTex.anisotropy=4;
const YO=-0.17, RO=0.82, SCR=0.76, ORBZ=rAt(YO)-0.06;
const orb=G(); orb.position.set(0,YO,ORBZ); torso.add(orb);
// screen and glass follow the torso's lean and sit back into the socket
const faceTilt=G(); faceTilt.rotation.x=0.17; faceTilt.position.z=-0.07; orb.add(faceTilt);
// z of the front plate surface, expressed in orb-local space
const zSurf=(x,y)=>{ const r=rAt(YO+y)*1.015+0.012; return Math.sqrt(Math.max(r*r-x*x,0.0004))-ORBZ; };
function ringStrip(n, inner, outer){ // inner/outer: a => [x,y,z]
  const pos=[], idx=[];
  for(let i=0;i<=n;i++){ const a=i/n*Math.PI*2; pos.push(...inner(a), ...outer(a)); }
  for(let i=0;i<n;i++){ const a=i*2,b=a+1,c=a+2,d=a+3; idx.push(a,c,b, b,c,d); }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
{
  const RIN=0.835, ROUT=0.93, LIFT=0.07;
  const ptIn=a=>{ const x=RIN*Math.cos(a), y=RIN*Math.sin(a); return [x,y,zSurf(x,y)+LIFT]; };
  const ptOut=a=>{ const x=ROUT*Math.cos(a), y=ROUT*Math.sin(a); return [x,y,zSurf(x,y)+0.004]; };
  orb.add(new THREE.Mesh(ringStrip(128, ptIn, ptOut), M.bezel));                       // raised bezel flush to the plate
  orb.add(new THREE.Mesh(ringStrip(128, a=>{ const p=ptIn(a); return [p[0]*0.93,p[1]*0.93,Math.min(p[2],0.1)-0.42]; }, ptIn), M.cup)); // dark socket wall
  const li=[], lo=[];
  for(let i=0;i<96;i++){ const a=i/96*Math.PI*2; li.push(new V3(...ptIn(a))); const o=ptOut(a); lo.push(new V3(o[0],o[1],o[2]+0.006)); }
  orb.add(inkLoop(li,0.016,true)); orb.add(inkLoop(lo,0.012,true));
  const g=new THREE.SphereGeometry(SCR,64,48,0,Math.PI);
  const p=g.attributes.position, uv=g.attributes.uv;
  for(let i=0;i<p.count;i++) uv.setXY(i,p.getX(i)/(2*SCR)+0.5,p.getY(i)/(2*SCR)+0.5);
  const screen=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map:faceTex}));
  screen.scale.z=0.34; screen.position.z=0.1; faceTilt.add(screen);
}
const shellMat=new THREE.ShaderMaterial({
  uniforms:{ ink:inkU, tint:{value:new THREE.Color('#e4e9f2')} },
  vertexShader:`varying vec3 vN; varying vec3 vV;
    void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.0); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
  fragmentShader:`uniform vec3 ink; uniform vec3 tint; varying vec3 vN; varying vec3 vV;
    void main(){
      vec3 n=normalize(vN), v=normalize(vV); float f=1.0-abs(dot(n,v));
      float rimLine=smoothstep(0.86,0.93,f);
      vec3 L=normalize(vec3(-0.45,0.6,0.65)); float spec=pow(max(dot(reflect(-L,n),v),0.0),60.0);
      float band=smoothstep(0.55,0.75,f)*(1.0-rimLine)*0.18;
      vec3 col=mix(tint,ink,rimLine); col=mix(col,vec3(1.0),spec);
      float a=0.05+band+rimLine*0.95+spec*0.85;
      gl_FragColor=vec4(col,clamp(a,0.0,1.0));
    }`,
  transparent:true, depthWrite:false
});
const shell=new THREE.Mesh(new THREE.SphereGeometry(RO,64,48),shellMat); shell.scale.z=0.58; shell.position.z=0.06; shell.renderOrder=10; faceTilt.add(shell);

/* ---------- 2D face drawing ----------
   Portal rule: an eye always hides its portal's back rim, its portal's front rim cuts it off,
   and it never paints over a front rim. The lower portal is seen from above (front rim = lower arc),
   the upper portal is seen from below (front rim = upper arc). Receding fully hides an eye. */
const hex=c=>'#'+c.getHexString();
function pillPath(ctx,cx,top,w,h){ const r=w/2; ctx.beginPath(); ctx.arc(cx,top+r,r,Math.PI,0); ctx.lineTo(cx+r,top+h-r); ctx.arc(cx,top+h-r,r,0,Math.PI); ctx.closePath(); }
function drawEye(ctx,cx,top,w,h,ca,cb,glow){
  ctx.save();
  ctx.globalAlpha=.95; ctx.fillStyle=ca; pillPath(ctx,cx-w*0.11,top,w,h); ctx.fill();
  ctx.globalAlpha=.85; ctx.fillStyle=cb; pillPath(ctx,cx+w*0.11,top,w,h); ctx.fill();
  ctx.globalAlpha=1; if(glow){ ctx.shadowColor='rgba(255,255,255,'+glow+')'; ctx.shadowBlur=w*0.35; }
  ctx.fillStyle='#ffffff'; pillPath(ctx,cx,top,w*0.8,h); ctx.fill();
  ctx.restore();
}
function rimArc(ctx,p,col,a0,a1){
  ctx.beginPath(); ctx.ellipse(p.cx,p.cy,p.rx,p.ry,0,a0,a1); ctx.lineWidth=11; ctx.strokeStyle='#141317'; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(p.cx,p.cy,p.rx,p.ry,0,a0,a1); ctx.lineWidth=5.5; ctx.strokeStyle=col; ctx.stroke();
}
function hole(ctx,p,dir){
  const g=ctx.createRadialGradient(p.cx,p.cy+dir*p.ry*0.3,2,p.cx,p.cy,p.rx);
  g.addColorStop(0,'#050507'); g.addColorStop(1,'#28272d');
  ctx.beginPath(); ctx.ellipse(p.cx,p.cy,p.rx,p.ry,0,0,Math.PI*2); ctx.fillStyle=g; ctx.fill();
}
const PL={cx:176,cy:356,rx:92,ry:19}, PR={cx:336,cy:158,rx:92,ry:19};
const EW=58, EH=206;
/* dir +1: eye rises out of a portal seen from above. dir -1: eye hangs from a portal seen from below. */
function portalEye(c,p,dir,recede,glide,rimCol,ca,cb){
  const back = dir>0 ? [Math.PI,Math.PI*2] : [0,Math.PI];
  const front= dir>0 ? [0,Math.PI] : [Math.PI,Math.PI*2];
  hole(c,p,dir); rimArc(c,p,rimCol,back[0],back[1]);
  const vis=Math.max(0,(EH-4)*(1-recede));
  if(vis>0.5){
    const ex=p.cx+glide, k=Math.min(1,vis/EW), ery=(p.ry*(EW/2)/p.rx+2)*k;
    c.save(); c.beginPath();
    if(dir>0){ c.rect(0,0,FW,p.cy); c.ellipse(ex,p.cy,EW/2+2,ery,0,0,Math.PI); }
    else     { c.rect(0,p.cy,FW,FW-p.cy); c.ellipse(ex,p.cy,EW/2+2,ery,0,Math.PI,Math.PI*2); }
    c.clip();
    const top = dir>0 ? p.cy-vis : p.cy+vis-EH;
    drawEye(c,ex,top,EW,EH,ca,cb,0.55);
    c.restore();
  }
  rimArc(c,p,rimCol,front[0],front[1]);
}
function drawFace(t){
  const c=fctx, ca=hex(colA), cb=hex(colB);
  const bg=c.createRadialGradient(210,190,20,256,256,256); bg.addColorStop(0,'#7c7b82'); bg.addColorStop(.7,'#4a4950'); bg.addColorStop(1,'#2c2b30');
  c.fillStyle=bg; c.fillRect(0,0,FW,FW);
  const glide=Math.max(-1,Math.min(1,P.eyeX/0.11))*(PL.rx-EW/2-8);
  portalEye(c,PR,-1,P.recedeR,glide,cb,cb,ca);
  portalEye(c,PL, 1,P.recedeL,glide,ca,ca,cb);
  c.save(); c.globalCompositeOperation='lighter'; c.lineCap='round';
  [[ca,0,1],[cb,2.2,1],['#bf5fff',4.1,0.6]].forEach(([col,ph,k])=>{
    c.beginPath(); for(let i=0;i<=80;i++){ const u=i/80, x=150+u*212, e=Math.sin(u*Math.PI);
      const w=Math.sin(u*14+t*6+ph)*0.6+Math.sin(u*27-t*9.5+ph*2)*0.4; const y=452+w*e*P.wave*430*k;
      if(i) c.lineTo(x,y); else c.moveTo(x,y); }
    c.strokeStyle=col; c.globalAlpha=0.85; c.lineWidth=3.2; c.stroke(); });
  c.restore();
  faceTex.needsUpdate=true;
}
function makeMiniFace(){ const cv=document.createElement('canvas'); cv.width=cv.height=160; const tex=new THREE.CanvasTexture(cv); tex.encoding=THREE.sRGBEncoding; return {cv,ctx:cv.getContext('2d'),tex}; }
function drawMini(m){
  const c=m.ctx, ca=hex(colA), cb=hex(colB);
  c.fillStyle='#f6f5f1'; c.fillRect(0,0,160,160);
  c.beginPath(); c.arc(80,80,70,0,Math.PI*2); c.lineWidth=9; c.strokeStyle='#17161b'; c.stroke();
  c.beginPath(); c.arc(80,80,58,0,Math.PI*2); c.lineWidth=2; c.strokeStyle='rgba(23,22,27,.25)'; c.stroke();
  const g=Math.max(-1,Math.min(1,P.eyeX/0.11))*8, H=60, W=18;
  const bar=(x,y,col)=>{ c.beginPath(); c.ellipse(x,y,17,4.5,0,0,Math.PI*2); c.fillStyle='#141317'; c.fill(); c.lineWidth=2.5; c.strokeStyle=col; c.stroke(); };
  // left: hangs from a top bar (upper portal pole), right: stands on a bottom bar (lower portal pole)
  const vL=H*(1-Math.min(1,Math.max(0,P.recedeR))), vR=H*(1-Math.min(1,Math.max(0,P.recedeL)));
  const xL=60+g, xR=100+g, yTop=48, yBot=112;
  if(vL>1){ c.save(); c.beginPath(); c.rect(0,yTop,160,160); c.clip(); drawEye(c,xL,yTop+vL-H,W,H,cb,ca,0); c.restore(); }
  bar(60,yTop,cb);
  bar(100,yBot,ca);
  if(vR>1){ c.save(); c.beginPath(); c.rect(0,0,160,yBot); c.clip(); drawEye(c,xR,yBot-vR,W,H,ca,cb,0); c.restore(); }
  m.tex.needsUpdate=true;
}

/* ================= ARMS ================= */
const LU=0.86, LF=0.9;
const REST={ L:{hand:new V3(-2.2,1.36,0.4), pole:new V3(-2.8,3.6,-0.9), ball:new V3(0,-0.7,0.0), aim:new V3(-0.45,0.25,1.1)},
             R:{hand:new V3( 2.2,1.36,0.4), pole:new V3( 2.8,3.6,-0.9), ball:new V3(0,-0.7,0.0), aim:new V3( 0.45,0.25,1.1)} };
/* Fingers: straight segments between ball joints.
   Walking fingers and the pinky have two ball joints (root, knuckle); the thumb has three (root, two knuckles).
   Every finger reaches for a point on the grasp ball. */
function seg(len,r0,r1,mat){ const m=part(new THREE.CylinderGeometry(r1,r0,len,14),mat||M.shell,0.015); m.position.y=-len/2; return m; }
function buildFinger(podBody,o){
  const base=new V3(Math.sin(o.az)*o.br, o.by, Math.cos(o.az)*o.br);
  const dirC=new V3(Math.sin(o.az)*Math.cos(o.lat),Math.sin(o.lat),Math.cos(o.az)*Math.cos(o.lat));
  const r=o.r, J=r*1.3;
  const root=part(new THREE.SphereGeometry(J,18,12),M.ball,0.013); root.position.copy(base); podBody.add(root);
  const f={base,dirC,l1:o.l1,l2:o.l2,l3:o.l3||0,polY:o.polY||0.35,curl:o.curl||0,foot:null,kn2:null,s3:null};
  f.s1=G(); podBody.add(f.s1);
  const a1=G(); a1.position.y=-J*0.8; f.s1.add(a1); a1.add(seg(o.l1-J*1.6,r*1.05,r*1.1));
  f.kn=part(new THREE.SphereGeometry(J,16,12),M.ball,0.013); podBody.add(f.kn);
  f.s2=G(); podBody.add(f.s2);
  if(o.tip==='thumb'){
    const a2=G(); a2.position.y=-J*0.8; f.s2.add(a2); a2.add(seg(o.l2-J*1.6,r*1.0,r*1.05));
    f.kn2=part(new THREE.SphereGeometry(J*0.95,16,12),M.ball,0.013); podBody.add(f.kn2);
    f.s3=G(); podBody.add(f.s3);
    const a3=G(); a3.position.y=-J*0.75; f.s3.add(a3);
    const tip=part(new THREE.CapsuleGeometry(r*0.95,Math.max(o.l3-J*0.75-r*0.95*2,0.03),6,14),M.shell,0.015); tip.position.y=-(o.l3-J*0.75)/2; a3.add(tip);
  } else if(o.tip==='foot'){
    const a2=G(); a2.position.y=-J*0.8; f.s2.add(a2); a2.add(seg(o.l2-J*0.8-0.05,r*1.05,r*1.22));
    const cuff=new THREE.Mesh(new THREE.TorusGeometry(r*1.15,0.012,6,20).rotateX(Math.PI/2),M.ink); cuff.position.y=-o.l2*0.45; f.s2.add(cuff);
    f.foot=G(); podBody.add(f.foot);
    f.foot.add(part(new THREE.CylinderGeometry(r*1.0,r*1.0,0.22,16),M.shell,0.015));
    const cap=part(new THREE.CylinderGeometry(r*1.02,r*1.02,0.04,16),M.dark,0.01); cap.position.y=0.11; f.foot.add(cap);
  } else {
    const a2=G(); a2.position.y=-J*0.8; f.s2.add(a2); a2.add(seg(o.l2-J*0.8-0.1,r*1.0,r*1.08));
    const blk=part(new THREE.BoxGeometry(r*2.2,0.14,r*2.4),M.shell,0.014); blk.position.y=-o.l2+0.07; f.s2.add(blk);
    const nail=new THREE.Mesh(new THREE.BoxGeometry(r*2.25,0.02,r*2.45),M.ink); nail.position.y=-o.l2+0.12; f.s2.add(nail);
  }
  return f;
}
function buildArm(side,k){
  const sLocal=new V3(side*1.18,0.8,0);
  // upper arm: the rounded shoulder shell itself, pivoting at the shoulder
  const upper=G(); scene.add(upper);
  const cap=part(new THREE.SphereGeometry(0.52,36,24),M.shell,0.028); upper.add(cap);
  const sleeveProf=[[0.41,-0.66],[0.43,-0.62],[0.47,-0.48],[0.5,-0.25],[0.505,0.0]].map(q=>new THREE.Vector2(q[0],q[1]));
  upper.add(part(new THREE.LatheGeometry(sleeveProf,40),M.shell,0.028));
  const lip=new THREE.Mesh(new THREE.TorusGeometry(0.41,0.022,8,40).rotateX(Math.PI/2),M.ink); lip.position.y=-0.66; upper.add(lip);
  const seam=new THREE.Mesh(new THREE.TorusGeometry(0.5,0.012,6,40).rotateX(Math.PI/2),M.ink); seam.position.y=-0.25; upper.add(seam);
  // the one middle joint
  const elbowBall=part(new THREE.SphereGeometry(0.33,28,20),M.joint,0.02); scene.add(elbowBall);
  // forearm: joint disc, rings, hatched band, straight into the hand
  const fore=G(); scene.add(fore);
  const disc=part(new THREE.CylinderGeometry(0.37,0.37,0.14,40),M.joint,0.02); disc.position.y=-0.16; fore.add(disc);
  const ornament=part(new THREE.TorusGeometry(0.22,0.04,8,30).rotateX(Math.PI/2),M.dark,0.01); ornament.position.y=-0.08; fore.add(ornament);
  [[0.32,0.32,0.16,-0.32,M.shell],[0.305,0.305,0.17,-0.48,M.hatch],[0.31,0.25,0.17,-0.645,M.shell],[0.2,0.18,0.1,-0.78,M.joint]].forEach(([ra,rb,h,y,m])=>{
    const c=part(new THREE.CylinderGeometry(ra,rb,h,36),m,0.02); c.position.y=y; fore.add(c); });
  const podYaw=G(); scene.add(podYaw);
  const podBody=G(); podBody.position.y=-0.42; podYaw.add(podBody);
  // faceted barrel body, narrow at the wrist, wide at the hips
  const podProf=[[0,-0.36],[0.2,-0.34],[0.34,-0.25],[0.42,-0.08],[0.43,0.08],[0.38,0.24],[0.28,0.35],[0.2,0.4],[0,0.41]].map(q=>new THREE.Vector2(q[0],q[1]));
  const podGeo=new THREE.LatheGeometry(podProf,10); podGeo.scale(1,1,0.92);
  podBody.add(part(podGeo,M.shell,0.03));
  const podSeam=[]; for(let i=0;i<40;i++){ const a=i/40*Math.PI*2; podSeam.push(new V3(Math.sin(a)*0.395,-0.17,Math.cos(a)*0.395*0.92)); }
  podBody.add(inkLoop(podSeam,0.009,true));
  // wrist collar with bolts
  const collar=part(new THREE.CylinderGeometry(0.22,0.24,0.08,24),M.joint,0.012); collar.position.y=0.4; podBody.add(collar);
  for(let i=0;i<10;i++){ const a=i/10*Math.PI*2; const b=new THREE.Mesh(new THREE.SphereGeometry(0.022,8,6),M.dark); b.position.set(Math.sin(a)*0.235,0.4,Math.cos(a)*0.235); podBody.add(b); }
  // face lens
  const mini=makeMiniFace();
  const lens=part(new THREE.CylinderGeometry(0.25,0.25,0.05,40).rotateX(Math.PI/2),M.plate,0.014); lens.position.set(0,0.06,0.375); podBody.add(lens);
  const faceImg=new THREE.Mesh(new THREE.CircleGeometry(0.25,40),new THREE.MeshBasicMaterial({map:mini.tex})); faceImg.position.set(0,0.06,0.4015); podBody.add(faceImg);
  // limbs: two walking fingers side by side under the front, a three-joint thumb on the outer side, a pinky on the inner side
  const fingers=[
    buildFinger(podBody,{az:-0.42,                 lat:-0.62, br:0.3,  by:-0.24, l1:0.36, l2:0.44, r:0.08,  tip:'foot', polY:0.5}),
    buildFinger(podBody,{az: 0.42,                 lat:-0.62, br:0.3,  by:-0.24, l1:0.36, l2:0.44, r:0.08,  tip:'foot', polY:0.5}),
    buildFinger(podBody,{az: side*(Math.PI/2+0.25),lat: 0.05, br:0.4,  by: 0.02, l1:0.18, l2:0.26, l3:0.3, r:0.068, tip:'thumb', polY:0.6, curl:0.06}),
    buildFinger(podBody,{az:-side*(Math.PI/2+0.25),lat:-0.15, br:0.38, by:-0.08, l1:0.3,  l2:0.36, r:0.07,  tip:'block', polY:0.45})
  ];
  return {side,k,sLocal,upper,elbowBall,fore,podYaw,podBody,fingers,mini,
    rest:REST[k].hand.clone(), poleRest:REST[k].pole.clone(), ballOff:REST[k].ball.clone(), aimOff:REST[k].aim.clone(),
    target:new V3(), pole:new V3(), aim:new V3(), E:new V3(), W:new V3(), S:new V3()};
}
const armL=buildArm(-1,'L'), armR=buildArm(1,'R'), arms=[armL,armR];

/* ---------- IK ---------- */
const _d=new V3(),_p=new V3(),_x=new V3(),_y=new V3(),_z=new V3(),_m=new THREE.Matrix4();
function ik2(S,T,Pp,l1,l2,E,W){
  _d.subVectors(T,S); let len=_d.length(); if(len<1e-5){ _d.set(0,-1,0); len=1e-3; } else _d.divideScalar(len);
  len=Math.min(Math.max(len,Math.abs(l1-l2)+1e-3),l1+l2-1e-3);
  _p.subVectors(Pp,S); _p.addScaledVector(_d,-_p.dot(_d));
  if(_p.lengthSq()<1e-8) _p.set(0,1,0).addScaledVector(_d,-_d.y); _p.normalize();
  const ca=Math.min(1,Math.max(-1,(l1*l1+len*len-l2*l2)/(2*l1*len))), sa=Math.sqrt(1-ca*ca);
  E.copy(S).addScaledVector(_d,ca*l1).addScaledVector(_p,sa*l1); W.copy(S).addScaledVector(_d,len);
}
function orient(g,from,to,pole){
  _y.subVectors(from,to).normalize(); _z.subVectors(pole,from);
  _x.crossVectors(_y,_z); if(_x.lengthSq()<1e-8) _x.set(1,0,0); _x.normalize(); _z.crossVectors(_x,_y);
  _m.makeBasis(_x,_y,_z); g.quaternion.setFromRotationMatrix(_m); g.position.copy(from);
}
const fK=new V3(),fT=new V3(),fC=new V3(),fPole=new V3(),fRad=new V3();
const _up=new V3(0,1,0), fK2=new V3(), fBend=new V3();
function solveFingers(a,grip){
  a.fingers.forEach(f=>{
    fRad.set(f.base.x,0,f.base.z).normalize();
    fC.copy(a.ballOff).addScaledVector(f.dirC,grip);
    fPole.copy(f.base).addScaledVector(fRad,0.7); fPole.y+=f.polY;
    ik2(f.base,fC,fPole,f.l1,f.l2+f.l3,fK,fT);
    orient(f.s1,f.base,fK,fPole); f.kn.position.copy(fK);
    if(f.s3){
      // thumb: split the outer bone at its second knuckle and bow it slightly outward
      fK2.copy(fK).lerp(fT,f.l2/(f.l2+f.l3)); fBend.subVectors(fPole,fK2); fBend.addScaledVector(fRad,0).normalize();
      fK2.addScaledVector(fBend,f.curl);
      orient(f.s2,fK,fK2,fPole); f.kn2.position.copy(fK2); orient(f.s3,fK2,fT,fPole);
    } else orient(f.s2,fK,fT,fPole);
    if(f.foot){ f.foot.position.copy(fT).addScaledVector(fRad,0.03); f.foot.position.y-=0.01; f.foot.quaternion.setFromUnitVectors(_up,fRad); }
  });
}
const off=new V3();
function applyArm(a){
  const k=a.k;
  torso.localToWorld(a.S.copy(a.sLocal));
  a.target.copy(a.rest).add(off.set(P[k+'Ox'],P[k+'Oy'],P[k+'Oz']));
  a.pole.copy(a.poleRest).add(off.set(P[k+'Px'],P[k+'Py'],P[k+'Pz']));
  a.aim.copy(a.target).add(a.aimOff);
  ik2(a.S,a.target,a.pole,LU,LF,a.E,a.W);
  orient(a.upper,a.S,a.E,a.pole); a.elbowBall.position.copy(a.E);
  orient(a.fore,a.E,a.W,a.pole);
  const yawT=Math.atan2(a.aimOff.x, a.aimOff.z);
  a.yaw=(a.yaw===undefined)?yawT:a.yaw+Math.atan2(Math.sin(yawT-a.yaw),Math.cos(yawT-a.yaw))*0.2;
  a.podYaw.position.copy(a.W); a.podYaw.rotation.set(0,a.yaw,a.side*P[k+'Tw']);
  a.podYaw.updateMatrixWorld(true);
  solveFingers(a,P[k+'Grip']);
}

/* ================= GROUND ================= */
const groundMat=new THREE.ShaderMaterial({
  uniforms:{ t:{value:0}, speed:{value:0.3}, glow:{value:0.85}, cA:{value:colA}, cB:{value:colB},
    pencil:{value:new THREE.Color('#8a8890')}, floorC:{value:FLOOR.paper.clone()}, sky:{value:SKY.paper.clone()},
    h1:{value:new THREE.Vector2()}, h2:{value:new THREE.Vector2()}, ctr:{value:new THREE.Vector2()}, camXZ:{value:new THREE.Vector2()} },
  vertexShader:'varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader:`
    uniform float t, speed, glow; uniform vec3 cA, cB, pencil, floorC, sky; uniform vec2 h1, h2, ctr, camXZ; varying vec3 vP;
    float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    float aa(float d,float w){ float fw=fwidth(d); return 1.0-smoothstep(w,w+fw*1.5,d); }
    void main(){
      vec2 p=vP.xz-ctr; float r=length(p); float a=atan(p.y,p.x);
      vec3 col=floorC*(0.92+0.08*hash(floor(vP.xz*90.0)));
      float sh=(1.0-smoothstep(0.0,1.7,r))*0.55+(1.0-smoothstep(0.0,0.55,length(vP.xz-h1)))*0.4+(1.0-smoothstep(0.0,0.55,length(vP.xz-h2)))*0.4;
      col*=1.0-min(sh,0.7);
      float m=smoothstep(0.75,1.2,r)*(1.0-smoothstep(3.6,7.0,r));
      float N=26.0; float sa=a/6.28318*N+0.18*sin(r*1.7+a*3.0);
      float S=aa(abs(fract(sa)-0.5)/N*6.28318*r,0.007)*(0.35+0.65*hash(vec2(floor(sa),3.0)));
      col=mix(col,pencil,S*0.35*m);
      float w1=0.2*sin(a*2.0+0.7+t*0.25)+0.1*sin(a*5.0-t*0.4);
      float L1=aa(abs(fract((r+w1)*1.05-t*speed)-0.5)/1.05,0.016);
      float w2=0.22*sin(a*3.0+2.1-t*0.3)+0.08*sin(a*7.0+t*0.5);
      float L2=aa(abs(fract((r+w2)*1.05-t*speed+0.5)-0.5)/1.05,0.016);
      float N2=6.0; float sb=a/6.28318*N2+0.28*sin(r*1.1+a*2.0)+0.08;
      float B=aa(abs(fract(sb)-0.5)/N2*6.28318*r,0.016); float bc=mod(floor(sb),2.0);
      float bm=m*smoothstep(1.0,1.8,r)*(1.0-smoothstep(3.0,5.8,r));
      col=mix(col,mix(cA,cB,bc),B*0.85*bm*glow);
      col=mix(col,cA,L1*m*glow); col=mix(col,cB,L2*m*glow);
      float fog=smoothstep(14.0,30.0,length(vP.xz-camXZ));
      gl_FragColor=vec4(mix(col,sky,fog),1.0);
    }`,
  extensions:{derivatives:true}
});
scene.add(new THREE.Mesh(new THREE.PlaneGeometry(120,120).rotateX(-Math.PI/2),groundMat));

/* ================= GIZMOS ================= */
const GZ={hand:'#ff9f1c', aim:'#ffd166', pole:'#bf5fff', ball:'#ffb44d', body:'#2fb866', look:'#2e9bff'};
const gizmoLayer=G(); scene.add(gizmoLayer);
const overMat=(c,o)=>new THREE.MeshBasicMaterial({color:new THREE.Color(c),transparent:true,opacity:o,depthTest:false,depthWrite:false});
const pickMat=new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthTest:false,depthWrite:false});
const billboards=[];
function handle(color,r,shape){
  const g=G(); gizmoLayer.add(g);
  const geo= shape==='oct'?new THREE.OctahedronGeometry(r): shape==='box'?new THREE.BoxGeometry(r*1.6,r*1.6,r*1.6): new THREE.SphereGeometry(r,16,12);
  const core=new THREE.Mesh(geo,overMat(color,.95)); core.renderOrder=1000; g.add(core);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(r*2.1,r*0.2,8,40),overMat(color,.85)); ring.renderOrder=1000; g.add(ring); billboards.push(ring);
  const pick=new THREE.Mesh(new THREE.SphereGeometry(Math.max(r*3.2,0.18),12,8),pickMat); g.add(pick);
  g.userData={pick,core}; return g;
}
function dashLine(color){
  const l=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new V3(),new V3()]),
    new THREE.LineDashedMaterial({color:new THREE.Color(color),dashSize:0.08,gapSize:0.06,transparent:true,opacity:.8,depthTest:false}));
  l.renderOrder=998; l.frustumCulled=false; gizmoLayer.add(l); return l;
}
function setLine(l,a,b){ const p=l.geometry.attributes.position; p.setXYZ(0,a.x,a.y,a.z); p.setXYZ(1,b.x,b.y,b.z); p.needsUpdate=true; l.computeLineDistances(); }
const gizmos=[];
const bodyBase={x:0,z:0,hover:1.85};
const BODY_H=1.85; // handle height above hover
const lookPt=new V3(0,2.1,4.6), LOOK_REST=lookPt.clone();
arms.forEach(a=>{
  const h=handle(GZ.hand,0.065), p=handle(GZ.pole,0.06,'oct'), am=handle(GZ.aim,0.045);
  const ballG=G(); gizmoLayer.add(ballG);
  const wire=new THREE.Mesh(new THREE.SphereGeometry(1,12,8),new THREE.MeshBasicMaterial({color:new THREE.Color(GZ.ball),wireframe:true,transparent:true,opacity:.3,depthTest:false,depthWrite:false}));
  wire.renderOrder=999; ballG.add(wire);
  const bc=new THREE.Mesh(new THREE.SphereGeometry(0.035,10,8),overMat(GZ.ball,.95)); bc.renderOrder=1000; ballG.add(bc);
  const bpick=new THREE.Mesh(new THREE.SphereGeometry(1,12,8),pickMat); ballG.add(bpick);
  a.gz={h,p,am,ballG,wire,bpick,poleLine:dashLine(GZ.pole),aimLine:dashLine(GZ.aim)};
  const K=a.k;
  gizmos.push(
    {pick:h.userData.pick, get:v=>v.copy(a.target), set:v=>{ v.y=Math.max(v.y,0.3); a.rest.copy(v).sub(off.set(P[K+'Ox'],P[K+'Oy'],P[K+'Oz'])); }},
    {pick:p.userData.pick, get:v=>v.copy(a.pole), set:v=>{ a.poleRest.copy(v).sub(off.set(P[K+'Px'],P[K+'Py'],P[K+'Pz'])); }},
    {pick:am.userData.pick, get:v=>v.copy(a.aim), set:v=>{ a.aimOff.copy(v).sub(a.target); }},
    {pick:bpick, get:v=>a.podBody.localToWorld(v.copy(a.ballOff)), set:v=>{ a.ballOff.copy(a.podBody.worldToLocal(v.clone())); }}
  );
});
const bodyG=handle(GZ.body,0.075,'box');
const bodyLine=dashLine(GZ.body);
gizmos.push({pick:bodyG.userData.pick, get:v=>v.set(root.position.x, bodyBase.hover+BODY_H, root.position.z),
  set:v=>{ const r=Math.hypot(v.x,v.z), s=r>3?3/r:1; bodyBase.x=v.x*s; bodyBase.z=v.z*s; bodyBase.hover=Math.max(1.5,Math.min(2.5,v.y-BODY_H)); }});
const lookG=handle(GZ.look,0.07);
const lookLine=dashLine(GZ.look);
gizmos.push({pick:lookG.userData.pick, get:v=>v.copy(lookPt), set:v=>{ lookPt.copy(v); if(lookMode!=='gizmo') setLook('gizmo'); }, look:true});
const _o=new V3(), _h=new V3();
function updateGizmos(){
  arms.forEach(a=>{
    const g=a.gz;
    g.h.position.copy(a.target); g.p.position.copy(a.pole); g.am.position.copy(a.aim);
    a.podBody.localToWorld(g.ballG.position.copy(a.ballOff));
    const gr=P[a.k+'Grip']; g.wire.scale.setScalar(gr); g.bpick.scale.setScalar(Math.max(gr,0.12));
    setLine(g.poleLine,a.E,a.pole); a.podBody.getWorldPosition(_o); setLine(g.aimLine,_o,a.aim);
  });
  bodyG.position.set(root.position.x, bodyBase.hover+BODY_H, root.position.z);
  torso.localToWorld(_h.set(0,1.25,0)); setLine(bodyLine,_h,bodyG.position);
  lookG.visible=lookLine.visible=(lookMode==='gizmo');
  lookG.position.copy(lookPt); orb.localToWorld(_o.set(0,0,0.8)); setLine(lookLine,_o,lookPt);
  billboards.forEach(b=>b.quaternion.copy(camera.quaternion));
}

/* ================= PARAMETERS: face and body run independently ================= */
const FACE_DEF={eyeX:0, recedeL:0, recedeR:0, wave:0.006, ring:0.3, glow:0.85};
const BODY_DEF={hover:1.85, yaw:0, pitch:0.03, roll:0,
  LOx:0,LOy:0,LOz:0, ROx:0,ROy:0,ROz:0, LPx:0,LPy:0,LPz:0, RPx:0,RPy:0,RPz:0, LGrip:0.3, RGrip:0.3, LTw:0, RTw:0};
const P=Object.assign({},FACE_DEF,BODY_DEF);
const RATE={ROx:10,ROy:6,RTw:10,LOy:6,wave:8,recedeL:14,recedeR:14};
const FACE_SLIDERS=[['eyeX','Eye glide',-0.11,0.11],['recedeL','Lower eye recede',-0.1,1],['recedeR','Upper eye recede',-0.1,1],['wave','Voice level',0,0.1]];
const BODY_SLIDERS=[['yaw','Torso turn',-0.8,0.8],['pitch','Torso lean',-0.3,0.4],['roll','Torso tilt',-0.3,0.3],
  ['LGrip','Left grasp ball',0.12,0.42],['RGrip','Right grasp ball',0.12,0.42],['LTw','Left hand roll',-0.6,0.6],['RTw','Right hand roll',-0.6,0.6]];
const facePose={}, bodyPose={};
FACE_SLIDERS.forEach(s=>facePose[s[0]]=FACE_DEF[s[0]]); BODY_SLIDERS.forEach(s=>bodyPose[s[0]]=BODY_DEF[s[0]]);
let faceState='idle', bodyState='idle', lookMode='cursor', turn=false, swap=0, swapTarget=0, showGizmos=true;
const cursor=new THREE.Vector2(), lookV=new THREE.Vector2(), lookTmp=new THREE.Vector2();
let nextBlink=2.5, blinkT=-1, blinkWhich=0;
const n1=t=>Math.sin(t)*0.6+Math.sin(t*2.3+1.7)*0.3+Math.sin(t*5.1+0.4)*0.1;

function lookSource(){
  if(lookMode==='cursor') return lookTmp.copy(cursor);
  if(lookMode==='gizmo'){
    const dx=lookPt.x-root.position.x, dz=lookPt.z-root.position.z, dy=lookPt.y-(bodyBase.hover+YO);
    const yaw=Math.atan2(dx,dz), pitch=Math.atan2(dy,Math.hypot(dx,dz));
    return lookTmp.set(Math.max(-1,Math.min(1,yaw/0.9)), Math.max(-1,Math.min(1,pitch/0.6)));
  }
  return lookTmp.set(0,0);
}
function faceTargets(t,dt,T){
  Object.assign(T,FACE_DEF); T.eyeX=n1(t*0.45)*0.035;
  let bl=0, br=0;
  if(faceState!=='manual'&&faceState!=='recede'){
    if(t>nextBlink&&blinkT<0){ blinkT=0; blinkWhich=Math.random()<0.25?(Math.random()<0.5?1:2):0; }
    if(blinkT>=0){ blinkT+=dt; const k=Math.sin(Math.min(blinkT/0.26,1)*Math.PI);
      if(blinkWhich!==2) bl=k*1.05; if(blinkWhich!==1) br=k*1.05;
      if(blinkT>0.26){ blinkT=-1; nextBlink=t+2.8+Math.random()*3.5; } }
  }
  switch(faceState){
    case 'listen': T.recedeL=-0.06; T.recedeR=-0.06; T.ring=0.12; T.glow=1.15; T.eyeX=n1(t*0.2)*0.02; break;
    case 'speak': { const syl=Math.abs(Math.sin(t*7.3))*(0.55+0.45*Math.sin(t*1.9)), on=0.5+0.5*Math.sin(t*0.8);
      T.wave=0.02+0.07*syl*on; T.ring=0.75; T.glow=1.0; T.recedeL=-0.05*syl; T.recedeR=-0.05*syl; break; }
    case 'alert': T.recedeL=-0.1; T.recedeR=-0.1; T.ring=1.3; T.glow=1.25; T.eyeX=Math.sin(t*3.3)*0.08; break;
    case 'recede': T.recedeL=1.05; T.recedeR=1.05; T.ring=0.06; T.glow=0.3; T.wave=0.002; T.eyeX=0; break;
    case 'manual': Object.assign(T,facePose); T.ring=0.25; break;
  }
  T.recedeL+=bl; T.recedeR+=br;
  if(lookMode!=='off'&&faceState!=='recede'&&faceState!=='manual') T.eyeX+=lookV.x*0.08;
  T.eyeX=Math.max(-0.11,Math.min(0.11,T.eyeX));
}
function bodyTargets(t,T){
  Object.assign(T,BODY_DEF); const B=bodyBase.hover;
  T.hover=B+Math.sin(t*1.3)*0.045; T.yaw=Math.sin(t*0.27)*0.08; T.pitch=0.03+Math.sin(t*0.6)*0.015; T.roll=Math.sin(t*0.41)*0.02;
  
  switch(bodyState){
    case 'listen': T.roll=0.1+Math.sin(t*0.5)*0.02; T.pitch=0.1; T.LOz=0.3; T.ROz=0.3; T.LOx=0.15; T.ROx=-0.15; break;
    case 'gesture': T.pitch=0.04+Math.sin(t*3.1)*0.03; T.yaw+=Math.sin(t*0.9)*0.06;
      T.LOx=0.35; T.LOy=0.75+Math.sin(t*1.9)*0.22; T.LOz=0.45; T.LGrip=0.3+Math.sin(t*2.3)*0.06; T.LTw=Math.sin(t*1.7)*0.2; break;
    case 'wave': T.ROx=-0.4+Math.sin(t*8.5)*0.32; T.ROy=2.35; T.ROz=0.5; T.RPx=0.3; T.RPy=-1.9; T.RPz=0.6; T.RGrip=0.38;
      T.RTw=Math.sin(t*8.5+0.6)*0.35; T.roll=-0.07; T.yaw=0.1; break;
    case 'alert': T.hover=B+0.21+Math.sin(t*5)*0.015; T.pitch=-0.06; T.LOx=-0.3; T.ROx=0.3; T.LOy=0.25; T.ROy=0.25; T.LGrip=0.38; T.RGrip=0.38; T.yaw=Math.sin(t*1.1)*0.25; break;
    case 'rest': T.hover=B-0.13+Math.sin(t*0.7)*0.02; T.pitch=0.16; T.roll=0.03; T.LOx=0.3; T.ROx=-0.3; T.LOz=0.15; T.ROz=0.15; T.LGrip=0.17; T.RGrip=0.17; break;
    case 'manual': Object.assign(T,bodyPose); T.hover=B; break;
  }
  if(lookMode!=='off'&&bodyState!=='rest'&&bodyState!=='manual'){ T.yaw+=lookV.x*0.22; T.pitch+=-lookV.y*0.04; }
}

/* ================= CAMERA & INPUT ================= */
const cam={yaw:0.18,pitch:0.22,dist:11,ty:1.5}, camGoal=Object.assign({},cam);
function placeCam(){ const cp=Math.cos(cam.pitch);
  camera.position.set(Math.sin(cam.yaw)*cp*cam.dist, cam.ty+Math.sin(cam.pitch)*cam.dist, Math.cos(cam.yaw)*cp*cam.dist); camera.lookAt(0,cam.ty,0); }
const ray=new THREE.Raycaster(), ndc=new THREE.Vector2(), dragPlane=new THREE.Plane(), hitP=new V3(), grabOff=new V3(), camDir=new V3();
let drag=null, gdrag=null;
function setNdc(e){ const r=stage.getBoundingClientRect(); ndc.set(((e.clientX-r.left)/r.width)*2-1,-((e.clientY-r.top)/r.height)*2+1); }
function pickGizmo(){ if(!showGizmos) return null; ray.setFromCamera(ndc,camera);
  const picks=gizmos.filter(g=>!g.look||lookMode==='gizmo').map(g=>g.pick);
  const hits=ray.intersectObjects(picks,false); return hits.length?gizmos.find(g=>g.pick===hits[0].object):null; }
stage.addEventListener('pointerdown',e=>{
  setNdc(e); try{ stage.setPointerCapture(e.pointerId); }catch(_){}
  const g=pickGizmo();
  if(g){ const pos=g.get(new V3()); camera.getWorldDirection(camDir); dragPlane.setFromNormalAndCoplanarPoint(camDir,pos);
    ray.ray.intersectPlane(dragPlane,hitP); grabOff.subVectors(hitP,pos); gdrag={g,id:e.pointerId}; stage.classList.add('over'); return; }
  drag={x:e.clientX,y:e.clientY,id:e.pointerId}; stage.classList.add('drag');
});
stage.addEventListener('pointermove',e=>{
  setNdc(e); if(!gdrag) cursor.copy(ndc);
  if(gdrag&&gdrag.id===e.pointerId){ ray.setFromCamera(ndc,camera); if(ray.ray.intersectPlane(dragPlane,hitP)) gdrag.g.set(hitP.sub(grabOff)); return; }
  if(drag&&drag.id===e.pointerId){
    camGoal.yaw-=(e.clientX-drag.x)*0.008; camGoal.pitch=Math.max(-0.02,Math.min(1.1,camGoal.pitch+(e.clientY-drag.y)*0.006));
    drag.x=e.clientX; drag.y=e.clientY; return; }
  stage.classList.toggle('over',!!pickGizmo());
});
const endDrag=()=>{ drag=null; gdrag=null; stage.classList.remove('drag'); };
stage.addEventListener('pointerup',endDrag); stage.addEventListener('pointercancel',endDrag);
stage.addEventListener('pointerleave',()=>{ if(!drag&&!gdrag) cursor.set(0,0); });
stage.addEventListener('wheel',e=>{ e.preventDefault(); camGoal.dist=Math.max(5.5,Math.min(20,camGoal.dist*(1+Math.sign(e.deltaY)*0.08))); },{passive:false});
function resize(){ const w=stage.clientWidth,h=stage.clientHeight; if(!w||!h) return;
  renderer.setSize(w,h,false); camera.aspect=w/h; if(w/h<0.8) camGoal.dist=Math.max(camGoal.dist,15); camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(stage); resize();

/* ================= SCENE MODE, POLES, UI ================= */
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const btnScene=document.getElementById('tScene'); let voidMode=0;
function setVoid(v){ voidMode=v; stage.dataset.scene=v?'void':'paper'; scene.background=(v?SKY.void:SKY.paper).clone();
  groundMat.uniforms.floorC.value.copy(v?FLOOR.void:FLOOR.paper); groundMat.uniforms.sky.value.copy(v?SKY.void:SKY.paper);
  groundMat.uniforms.pencil.value.set(v?'#77758a':'#8a8890'); btnScene.setAttribute('aria-pressed',String(!!v)); }
const darkPref=document.documentElement.dataset.theme==='dark'||(!document.documentElement.dataset.theme&&matchMedia('(prefers-color-scheme: dark)').matches);
setVoid(darkPref?1:0); btnScene.onclick=()=>setVoid(voidMode?0:1);
function applyPoles(){ colA.copy(CYAN).lerp(MAG,swap); colB.copy(MAG).lerp(CYAN,swap);
  document.getElementById('d1').style.background=hex(colA); document.getElementById('d2').style.background=hex(colB); }
applyPoles();

function buildSliders(el,list,store,onTouch){
  list.forEach(([k,label,min,max])=>{
    const l=document.createElement('label');
    l.innerHTML=`<span>${label}</span><output id="o_${k}">${store[k].toFixed(2)}</output><input type="range" id="s_${k}" min="${min}" max="${max}" step="0.005" value="${store[k]}">`;
    el.appendChild(l); const inp=l.querySelector('input');
    inp.addEventListener('input',()=>{ store[k]=+inp.value; document.getElementById('o_'+k).textContent=(+inp.value).toFixed(2); onTouch(); });
  });
}
function syncSliders(list,store){ list.forEach(([k])=>{ store[k]=+P[k].toFixed(3); document.getElementById('s_'+k).value=store[k]; document.getElementById('o_'+k).textContent=store[k].toFixed(2); }); }
const faceBtns=[...document.querySelectorAll('[data-face]')], bodyBtns=[...document.querySelectorAll('[data-body]')], lookBtns=[...document.querySelectorAll('[data-look]')];
const faceManual=document.getElementById('faceManual'), bodyManual=document.getElementById('bodyManual');
function setFace(s){ if(!faceBtns.some(b=>b.dataset.face===s)) return false;
  if(s==='manual'&&faceState!=='manual') syncSliders(FACE_SLIDERS,facePose);
  faceState=s; faceBtns.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.face===s))); faceManual.hidden=s!=='manual'; return true; }
function setBody(s){ if(!bodyBtns.some(b=>b.dataset.body===s)) return false;
  if(s==='manual'&&bodyState!=='manual') syncSliders(BODY_SLIDERS,bodyPose);
  bodyState=s; bodyBtns.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.body===s))); bodyManual.hidden=s!=='manual'; return true; }
function setLook(m){ lookMode=m; lookBtns.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.look===m))); }
faceBtns.forEach(b=>b.onclick=()=>setFace(b.dataset.face));
bodyBtns.forEach(b=>b.onclick=()=>setBody(b.dataset.body));
lookBtns.forEach(b=>b.onclick=()=>setLook(b.dataset.look));
buildSliders(faceManual,FACE_SLIDERS,facePose,()=>{ if(faceState!=='manual') setFace('manual'); });
buildSliders(bodyManual,BODY_SLIDERS,bodyPose,()=>{ if(bodyState!=='manual') setBody('manual'); });
const btnG=document.getElementById('tGizmo'), btnT=document.getElementById('tTurn'), btnS=document.getElementById('tSwap');
btnG.onclick=()=>{ showGizmos=!showGizmos; gizmoLayer.visible=showGizmos; btnG.setAttribute('aria-pressed',String(showGizmos)); };
btnT.onclick=()=>{ turn=!turn; btnT.setAttribute('aria-pressed',String(turn)); };
btnS.onclick=()=>{ swapTarget=swapTarget?0:1; btnS.setAttribute('aria-pressed',String(!!swapTarget)); };
document.getElementById('tReset').onclick=()=>{
  arms.forEach(a=>{ a.rest.copy(REST[a.k].hand); a.poleRest.copy(REST[a.k].pole); a.ballOff.copy(REST[a.k].ball); a.aimOff.copy(REST[a.k].aim); });
  bodyBase.x=0; bodyBase.z=0; bodyBase.hover=1.85; lookPt.copy(LOOK_REST); };

const sideArm=s=>(String(s).toLowerCase()[0]==='l')?armL:armR;
window.RaBbLE={ setFace, setBody, setLook:(x,y,z)=>{ lookPt.set(x,y,z); setLook('gizmo'); }, params:P, facePose, bodyPose,
  setHand:(s,x,y,z)=>sideArm(s).rest.set(x,y,z), setPole:(s,x,y,z)=>sideArm(s).poleRest.set(x,y,z),
  setGrip:(s,r)=>{ setBody('manual'); bodyPose[sideArm(s).k+'Grip']=r; },
  moveBody:(x,z,h)=>{ bodyBase.x=x; bodyBase.z=z; if(h!==undefined) bodyBase.hover=h; },
  rig:{ root, hover, torso, orb, arms:{left:armL,right:armR}, faceCanvas:faceCv }, swapPoles:()=>btnS.click() };

/* ================= LOOP ================= */
const clock=new THREE.Clock(); let t=0; const T={}, tmpW=new V3();
function frame(){
  const dt=Math.min(clock.getDelta(),0.05); t+=dt;
  lookV.lerp(lookSource(),1-Math.exp(-dt*4));
  faceTargets(t,dt,T); bodyTargets(t,T);
  for(const k in T){ P[k]+=(T[k]-P[k])*(1-Math.exp(-dt*(RATE[k]||4))); }
  if(Math.abs(swap-swapTarget)>0.001){ swap+=(swapTarget-swap)*(1-Math.exp(-dt*5)); applyPoles(); }
  const kr=1-Math.exp(-dt*6);
  root.position.x+=(bodyBase.x-root.position.x)*kr; root.position.z+=(bodyBase.z-root.position.z)*kr;
  hover.position.y=P.hover; torso.rotation.set(P.pitch,P.yaw,P.roll,'YXZ');
  root.updateMatrixWorld(true);
  arms.forEach(applyArm);
  drawFace(t); drawMini(armL.mini); drawMini(armR.mini);
  const g=groundMat.uniforms; g.t.value=t*(reduce?0.3:1); g.speed.value=P.ring; g.glow.value=P.glow;
  g.ctr.value.set(root.position.x,root.position.z);
  armL.podBody.localToWorld(tmpW.copy(armL.ballOff)); g.h1.value.set(tmpW.x,tmpW.z);
  armR.podBody.localToWorld(tmpW.copy(armR.ballOff)); g.h2.value.set(tmpW.x,tmpW.z);
  if(turn&&!drag&&!gdrag) camGoal.yaw+=dt*0.25;
  const k=1-Math.exp(-dt*8); cam.yaw+=(camGoal.yaw-cam.yaw)*k; cam.pitch+=(camGoal.pitch-cam.pitch)*k; cam.dist+=(camGoal.dist-cam.dist)*k;
  placeCam(); g.camXZ.value.set(camera.position.x,camera.position.z);
  if(showGizmos) updateGizmos();
  renderer.render(scene,camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
})();
}
