/**
 * high-entropy/rave/run.js: moved from RaBbLE-Xperimental (drop 20261013-rabble-rave), body unchanged (S358), poles on the palette (S359).
 * `env` stands in for the page: document is the element's shadow root, and timers, listeners and audio stop with it.
 */
export function run({ document, window, requestAnimationFrame, cancelAnimationFrame, addEventListener, removeEventListener, setTimeout, setInterval, clearTimeout, clearInterval, THREE, AudioContext, ResizeObserver, IntersectionObserver, MutationObserver }) {
(function(){
const stage=document.getElementById('stage'), canvas=document.getElementById('c');
if(!window.THREE){ stage.insertAdjacentHTML('beforeend','<div class="err">Three.js did not load, so the stage cannot render here.</div>'); return; }
let renderer;
try{ renderer=new THREE.WebGLRenderer({canvas, antialias:true}); }
catch(e){ stage.insertAdjacentHTML('beforeend','<div class="err">WebGL is unavailable in this browser.</div>'); return; }
renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
renderer.outputEncoding=THREE.sRGBEncoding;
renderer.localClippingEnabled=true;

const V3=THREE.Vector3, G=()=>new THREE.Group();
const scene=new THREE.Scene();
const SKY=new THREE.Color('#07070b'); scene.background=SKY;
const camera=new THREE.PerspectiveCamera(34,1,0.1,220);
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const sm=x=>{ x=clamp(x,0,1); return x*x*(3-2*x); };
const n1=t=>Math.sin(t)*0.6+Math.sin(t*2.3+1.7)*0.3+Math.sin(t*5.1+0.4)*0.1;

/* ================= PALETTE (entity spec section 2) ================= */
const CYAN=new THREE.Color('#00f5ff'), MAG=new THREE.Color('#ff2d9b'), VIO=new THREE.Color('#bf5fff'), BLUE=new THREE.Color('#3d5cff'), WHITE=new THREE.Color('#f2f1ff');
const colA=CYAN.clone(), colB=MAG.clone();
const inkU={value:new THREE.Color('#17161b')};
const hex=c=>'#'+c.getHexString();
const ramp=(()=>{ const d=new Uint8Array([110,110,110,255,185,185,185,255,255,255,255,255]);
  const t=new THREE.DataTexture(d,3,1,THREE.RGBAFormat); t.minFilter=t.magFilter=THREE.NearestFilter; t.needsUpdate=true; return t; })();
function hatchTex(base,ink,step,rx,ry){
  const c=document.createElement('canvas'); c.width=c.height=128; const g=c.getContext('2d');
  g.fillStyle=base; g.fillRect(0,0,128,128); g.strokeStyle=ink; g.lineWidth=1.6; g.globalAlpha=.75;
  for(let i=-128;i<256;i+=step){ g.beginPath(); g.moveTo(i,0); g.lineTo(i+128,128); g.stroke(); g.beginPath(); g.moveTo(i+128,0); g.lineTo(i,128); g.stroke(); }
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(rx,ry); t.encoding=THREE.sRGBEncoding; return t;
}
const HT={hatch:hatchTex('#cfccc6','#2b2a2e',9,6,1), vent:hatchTex('#d6d3ce','#3a393e',10,5,4), cap:hatchTex('#a9a6a1','#2b2a2e',7,3,3)};
const toon=(hex,map,side)=>new THREE.MeshToonMaterial({color:new THREE.Color(hex), gradientMap:ramp, map:map||null, side:side||THREE.FrontSide});
const basic=(c,side)=>new THREE.MeshBasicMaterial({color:new THREE.Color(c), side:side||THREE.FrontSide});
const DS=THREE.DoubleSide;

/* hull outlines: ink for most styles, glowing for blacklight */
const HULL_VS='uniform float th; void main(){ vec3 p=position+normal*th; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }';
const HULL_FS='uniform vec3 col; void main(){ gl_FragColor=vec4(col,1.0); }';
const outlineCache={}, neonCache={};
const neonU={value:CYAN.clone()};
function outlineMat(th){ return outlineCache[th]||(outlineCache[th]=new THREE.ShaderMaterial({uniforms:{th:{value:th},col:inkU},vertexShader:HULL_VS,fragmentShader:HULL_FS,side:THREE.BackSide})); }
function neonHull(th){ return neonCache[th]||(neonCache[th]=new THREE.ShaderMaterial({uniforms:{th:{value:th*1.7},col:neonU},vertexShader:HULL_VS,fragmentShader:HULL_FS,side:THREE.BackSide})); }

/* ================= SHARED FACE CANVASES ================= */
const FW=512;
const faceCv=document.createElement('canvas'); faceCv.width=faceCv.height=FW;
const fctx=faceCv.getContext('2d');
const faceTex=new THREE.CanvasTexture(faceCv); faceTex.encoding=THREE.sRGBEncoding; faceTex.anisotropy=4;
const miniCv=document.createElement('canvas'); miniCv.width=miniCv.height=160;
const mctx=miniCv.getContext('2d');
const miniTex=new THREE.CanvasTexture(miniCv); miniTex.encoding=THREE.sRGBEncoding;

const nameMat=new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
(function(){ const draw=()=>{ const c=document.createElement('canvas'); c.width=256; c.height=512; const g=c.getContext('2d');
    g.translate(128,256); g.rotate(-Math.PI/2+0.28); g.fillStyle='#2a292e'; g.font='700 92px Kalam, "Comic Neue", cursive';
    g.textAlign='center'; g.textBaseline='middle'; g.fillText('RaBbLE',0,0);
    const t=new THREE.CanvasTexture(c); t.encoding=THREE.sRGBEncoding; nameMat.map=t; nameMat.needsUpdate=true; };
  (document.fonts&&document.fonts.load)?document.fonts.load('700 92px Kalam').then(draw,draw):draw(); })();

const glassMat=new THREE.ShaderMaterial({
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

/* ================= RENDER STYLES (the "other renders" of the entity) ================= */
const holoU={t:{value:0}, cA:{value:colA}, cB:{value:colB}, beat:{value:0}};
const HOLO_VS=`varying vec3 vN; varying vec3 vV; varying vec3 vW;
  void main(){ vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vN=normalize(normalMatrix*normal); vec4 mv=viewMatrix*w; vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
const HOLO_FS=`uniform float t, beat; uniform vec3 cA, cB; varying vec3 vN; varying vec3 vV; varying vec3 vW;
  void main(){ float f=1.0-abs(dot(normalize(vN),normalize(vV)));
    vec3 c=mix(cA,cB,smoothstep(0.4,3.6,vW.y+sin(vW.x*0.7+t)*0.5));
    float scan=0.55+0.45*sin(vW.y*42.0-t*7.0);
    float a=(0.05+pow(f,2.0)*0.95)*scan*(0.7+0.6*beat);
    gl_FragColor=vec4(c*1.15,clamp(a,0.0,1.0)); }`;
const holoMk=side=>new THREE.ShaderMaterial({uniforms:holoU,vertexShader:HOLO_VS,fragmentShader:HOLO_FS,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side});
const holo=holoMk(THREE.FrontSide), holoDS=holoMk(DS);
const addBasic=(o)=>new THREE.MeshBasicMaterial(Object.assign({transparent:true,depthWrite:false,blending:THREE.AdditiveBlending},o));

function matcapTex(){
  const c=document.createElement('canvas'); c.width=c.height=256; const g=c.getContext('2d');
  const lg=g.createLinearGradient(0,0,0,256);
  lg.addColorStop(0,'#f6f7ff'); lg.addColorStop(0.4,'#8a90a6'); lg.addColorStop(0.5,'#15141b'); lg.addColorStop(0.64,'#3b3448'); lg.addColorStop(1,'#ff2d9b');
  g.fillStyle=lg; g.fillRect(0,0,256,256);
  const blob=(x,y,r,col)=>{ const rg=g.createRadialGradient(x,y,0,x,y,r); rg.addColorStop(0,col); rg.addColorStop(1,'rgba(0,0,0,0)'); g.fillStyle=rg; g.fillRect(0,0,256,256); };
  blob(52,128,92,'rgba(0,245,255,.85)'); blob(206,150,80,'rgba(255,45,155,.7)'); blob(96,66,42,'rgba(255,255,255,.95)');
  g.globalCompositeOperation='destination-in'; g.beginPath(); g.arc(128,128,128,0,Math.PI*2); g.fill();
  const t=new THREE.CanvasTexture(c); t.encoding=THREE.sRGBEncoding; return t;
}
const mcTex=matcapTex();
const mc=(c,side)=>new THREE.MeshMatcapMaterial({matcap:mcTex,color:new THREE.Color(c),side:side||THREE.FrontSide});
const cupMat=basic('#121116',DS), inkMat=basic('#17161b');
const screenMat=new THREE.MeshBasicMaterial({map:faceTex}), miniMat=new THREE.MeshBasicMaterial({map:miniTex});
const neonBody=basic('#100f17'), neonBodyDS=basic('#100f17',DS), neonInk=new THREE.MeshBasicMaterial({color:CYAN.clone()});

const STYLES={
  toon:{label:'Lead · toon', hull:outlineMat, ink:inkMat, screen:screenMat, mini:miniMat, glass:glassMat, name:nameMat, M:{
    shell:toon('#efede9'), plate:toon('#f8f7f4'), joint:toon('#c4c1bc'), ball:toon('#8f8c8a'), dark:toon('#5f5c5b'),
    bezel:toon('#d9d6d1',null,DS), cup:cupMat, hatch:toon('#ffffff',HT.hatch), vent:toon('#ffffff',HT.vent), hatchCap:toon('#ffffff',HT.cap),
    lens:new THREE.MeshStandardMaterial({color:'#1b1a1f',roughness:.15,metalness:.2}) }},
  holo:{label:'Hologram', hull:null, ink:addBasic({color:new THREE.Color('#bff6ff'),opacity:.55}),
    screen:addBasic({map:faceTex}), mini:addBasic({map:miniTex}), glass:null, name:null,
    M:{shell:holo, plate:holo, joint:holo, ball:holo, dark:holo, bezel:holoDS, cup:holoDS, hatch:holo, vent:holo, hatchCap:holo, lens:holo}},
  neon:{label:'Blacklight', hull:neonHull, ink:neonInk, screen:screenMat, mini:miniMat, glass:null, name:null,
    M:{shell:neonBody, plate:neonBody, joint:neonBody, ball:neonBody, dark:neonBody, bezel:neonBodyDS, cup:neonBodyDS, hatch:neonBody, vent:neonBody, hatchCap:neonBody, lens:neonBody}},
  chrome:{label:'Chrome', hull:t=>outlineMat(+(t*0.7).toFixed(4)), ink:inkMat, screen:screenMat, mini:miniMat, glass:glassMat, name:nameMat, M:{
    shell:mc('#ffffff'), plate:mc('#ffffff'), joint:mc('#9a98a8'), ball:mc('#7c7a88'), dark:mc('#55536a'), bezel:mc('#c9c7d4',DS), cup:cupMat,
    hatch:mc('#b9b7c6'), vent:mc('#b9b7c6'), hatchCap:mc('#8f8d9c'), lens:basic('#0e0d12') }},
  ink:{label:'Ink', hull:t=>outlineMat(+(t*1.6).toFixed(4)), ink:inkMat, screen:screenMat, mini:miniMat, glass:glassMat, name:nameMat, M:{
    shell:basic('#f3f1ea'), plate:basic('#fbfaf6'), joint:basic('#d5d2ca'), ball:basic('#aeaba5'), dark:basic('#57545c'), bezel:basic('#e2dfd8',DS), cup:cupMat,
    hatch:new THREE.MeshBasicMaterial({map:HT.hatch}), vent:new THREE.MeshBasicMaterial({map:HT.vent}), hatchCap:new THREE.MeshBasicMaterial({map:HT.cap}), lens:basic('#1b1a1f') }}
};

/* ================= ENTITY FACTORY (geometry per rebuild spec sections 3-7) ================= */
const prof=[[0,-1.22],[0.9,-1.22],[1.02,-1.12],[1.12,-0.75],[1.24,-0.2],[1.33,0.35],[1.34,0.75],[1.25,1.02],[1.0,1.16],[0.55,1.22],[0,1.22]];
function rAt(y){ y=Math.max(-1.22,Math.min(1.22,y)); for(let i=1;i<prof.length-1;i++){ const a=prof[i],b=prof[i+1]; if(y>=a[1]&&y<=b[1]) return a[0]+(b[0]-a[0])*((y-a[1])/((b[1]-a[1])||1)); } return 0.9; }
const surf=(ph,y,off)=>{ const r=rAt(y)*1.015+(off===undefined?0.02:off); return new V3(Math.sin(ph)*r,y,Math.cos(ph)*r); };
const YO=-0.17, RO=0.82, SCR=0.76, ORBZ=rAt(YO)-0.06;
const zSurf=(x,y)=>{ const r=rAt(YO+y)*1.015+0.012; return Math.sqrt(Math.max(r*r-x*x,0.0004))-ORBZ; };
function ringStrip(n, inner, outer){
  const pos=[], idx=[];
  for(let i=0;i<=n;i++){ const a=i/n*Math.PI*2; pos.push(...inner(a), ...outer(a)); }
  for(let i=0;i<n;i++){ const a=i*2,b=a+1,c=a+2,d=a+3; idx.push(a,c,b, b,c,d); }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const LU=0.86, LF=0.9;
const REST={ L:{hand:new V3(-2.2,1.36,0.4), pole:new V3(-2.8,3.6,-0.9), ball:new V3(0,-0.7,0.0), aim:new V3(-0.45,0.25,1.1)},
             R:{hand:new V3( 2.2,1.36,0.4), pole:new V3( 2.8,3.6,-0.9), ball:new V3(0,-0.7,0.0), aim:new V3( 0.45,0.25,1.1)} };
const FACE_DEF={eyeX:0, recedeL:0, recedeR:0, wave:0.006, ring:0.3, glow:0.85};
const BODY_DEF={hover:1.85, yaw:0, pitch:0.03, roll:0,
  LOx:0,LOy:0,LOz:0, ROx:0,ROy:0,ROz:0, LPx:0,LPy:0,LPz:0, RPx:0,RPy:0,RPz:0, LGrip:0.3, RGrip:0.3, LTw:0, RTw:0};

function makeEntity(style,opt){
  const M=style.M;
  const part=(geo,mat,th)=>{ const m=new THREE.Mesh(geo,mat); const h=(th&&style.hull)?style.hull(th):null; if(h) m.add(new THREE.Mesh(geo,h)); return m; };
  const inkLoop=(pts,r,closed)=>new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts,closed,'centripetal'),pts.length*4,r,6,closed),style.ink);
  const ent=G(); ent.position.set(opt.x,0,opt.z); ent.scale.setScalar(opt.s); ent.rotation.y=opt.ry; scene.add(ent);
  const root=G(); ent.add(root); const hover=G(); root.add(hover); const torso=G(); hover.add(torso);

  /* torso */
  torso.add(part(new THREE.LatheGeometry(prof.map(p=>new THREE.Vector2(p[0],p[1])),64),M.shell,0.03));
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
    const lens=new THREE.Mesh(new THREE.SphereGeometry(0.075,20,14),M.lens); lens.scale.z=.6; s.add(lens);
    const drip=part(new THREE.ConeGeometry(0.035,0.14,12),M.joint,0.01); drip.rotation.z=Math.PI; drip.position.set(0,-0.13,0.01); drip.scale.y=0.75; s.add(drip); }
  if(style.name){ const pts=[]; for(let i=0;i<=8;i++){ const y=0.12+0.8*i/8; pts.push(new THREE.Vector2(rAt(y)*1.015+0.016,y)); }
    torso.add(new THREE.Mesh(new THREE.LatheGeometry(pts,16,-0.93,0.24),style.name)); }
  { const b=part(new THREE.CylinderGeometry(0.86,0.7,0.2,48),M.joint,0.022); b.position.y=-1.3; torso.add(b);
    const b2=part(new THREE.CylinderGeometry(0.62,0.5,0.1,40),M.dark,0.016); b2.position.y=-1.44; torso.add(b2); }

  /* face socket, screen, glass */
  const orb=G(); orb.position.set(0,YO,ORBZ); torso.add(orb);
  const faceTilt=G(); faceTilt.rotation.x=0.17; faceTilt.position.z=-0.07; orb.add(faceTilt);
  {
    const RIN=0.835, ROUT=0.93, LIFT=0.07;
    const ptIn=a=>{ const x=RIN*Math.cos(a), y=RIN*Math.sin(a); return [x,y,zSurf(x,y)+LIFT]; };
    const ptOut=a=>{ const x=ROUT*Math.cos(a), y=ROUT*Math.sin(a); return [x,y,zSurf(x,y)+0.004]; };
    orb.add(new THREE.Mesh(ringStrip(128, ptIn, ptOut), M.bezel));
    orb.add(new THREE.Mesh(ringStrip(128, a=>{ const p=ptIn(a); return [p[0]*0.93,p[1]*0.93,Math.min(p[2],0.1)-0.42]; }, ptIn), M.cup));
    const li=[], lo=[];
    for(let i=0;i<96;i++){ const a=i/96*Math.PI*2; li.push(new V3(...ptIn(a))); const o=ptOut(a); lo.push(new V3(o[0],o[1],o[2]+0.006)); }
    orb.add(inkLoop(li,0.016,true)); orb.add(inkLoop(lo,0.012,true));
    const g=new THREE.SphereGeometry(SCR,64,48,0,Math.PI);
    const p=g.attributes.position, uv=g.attributes.uv;
    for(let i=0;i<p.count;i++) uv.setXY(i,p.getX(i)/(2*SCR)+0.5,p.getY(i)/(2*SCR)+0.5);
    const screen=new THREE.Mesh(g,style.screen); screen.scale.z=0.34; screen.position.z=0.1; faceTilt.add(screen);
    if(style.glass){ const sh=new THREE.Mesh(new THREE.SphereGeometry(RO,64,48),style.glass); sh.scale.z=0.58; sh.position.z=0.06; sh.renderOrder=10; faceTilt.add(sh); }
  }

  /* fingers: straight segments between ball joints, every tip reaches for the grasp ball */
  function seg(len,r0,r1,mat){ const m=part(new THREE.CylinderGeometry(r1,r0,len,12),mat||M.shell,0.015); m.position.y=-len/2; return m; }
  function buildFinger(podBody,o){
    const base=new V3(Math.sin(o.az)*o.br, o.by, Math.cos(o.az)*o.br);
    const dirC=new V3(Math.sin(o.az)*Math.cos(o.lat),Math.sin(o.lat),Math.cos(o.az)*Math.cos(o.lat));
    const r=o.r, J=r*1.3;
    const root=part(new THREE.SphereGeometry(J,14,10),M.ball,0.013); root.position.copy(base); podBody.add(root);
    const f={base,dirC,l1:o.l1,l2:o.l2,l3:o.l3||0,polY:o.polY||0.35,curl:o.curl||0,foot:null,kn2:null,s3:null};
    f.s1=G(); podBody.add(f.s1);
    const a1=G(); a1.position.y=-J*0.8; f.s1.add(a1); a1.add(seg(o.l1-J*1.6,r*1.05,r*1.1));
    f.kn=part(new THREE.SphereGeometry(J,14,10),M.ball,0.013); podBody.add(f.kn);
    f.s2=G(); podBody.add(f.s2);
    if(o.tip==='thumb'){
      const a2=G(); a2.position.y=-J*0.8; f.s2.add(a2); a2.add(seg(o.l2-J*1.6,r*1.0,r*1.05));
      f.kn2=part(new THREE.SphereGeometry(J*0.95,14,10),M.ball,0.013); podBody.add(f.kn2);
      f.s3=G(); podBody.add(f.s3);
      const a3=G(); a3.position.y=-J*0.75; f.s3.add(a3);
      const tip=part(new THREE.CapsuleGeometry(r*0.95,Math.max(o.l3-J*0.75-r*0.95*2,0.03),6,12),M.shell,0.015); tip.position.y=-(o.l3-J*0.75)/2; a3.add(tip);
    } else if(o.tip==='foot'){
      const a2=G(); a2.position.y=-J*0.8; f.s2.add(a2); a2.add(seg(o.l2-J*0.8-0.05,r*1.05,r*1.22));
      const cuff=new THREE.Mesh(new THREE.TorusGeometry(r*1.15,0.012,6,20).rotateX(Math.PI/2),style.ink); cuff.position.y=-o.l2*0.45; f.s2.add(cuff);
      f.foot=G(); podBody.add(f.foot);
      f.foot.add(part(new THREE.CylinderGeometry(r*1.0,r*1.0,0.22,14),M.shell,0.015));
      const cap=part(new THREE.CylinderGeometry(r*1.02,r*1.02,0.04,14),M.dark,0.01); cap.position.y=0.11; f.foot.add(cap);
    } else {
      const a2=G(); a2.position.y=-J*0.8; f.s2.add(a2); a2.add(seg(o.l2-J*0.8-0.1,r*1.0,r*1.08));
      const blk=part(new THREE.BoxGeometry(r*2.2,0.14,r*2.4),M.shell,0.014); blk.position.y=-o.l2+0.07; f.s2.add(blk);
      const nail=new THREE.Mesh(new THREE.BoxGeometry(r*2.25,0.02,r*2.45),style.ink); nail.position.y=-o.l2+0.12; f.s2.add(nail);
    }
    return f;
  }
  function buildArm(side,k){
    const sLocal=new V3(side*1.18,0.8,0);
    const upper=G(); ent.add(upper);
    upper.add(part(new THREE.SphereGeometry(0.52,32,22),M.shell,0.028));
    const sleeveProf=[[0.41,-0.66],[0.43,-0.62],[0.47,-0.48],[0.5,-0.25],[0.505,0.0]].map(q=>new THREE.Vector2(q[0],q[1]));
    upper.add(part(new THREE.LatheGeometry(sleeveProf,36),M.shell,0.028));
    const lip=new THREE.Mesh(new THREE.TorusGeometry(0.41,0.022,8,40).rotateX(Math.PI/2),style.ink); lip.position.y=-0.66; upper.add(lip);
    const seam=new THREE.Mesh(new THREE.TorusGeometry(0.5,0.012,6,40).rotateX(Math.PI/2),style.ink); seam.position.y=-0.25; upper.add(seam);
    const elbowBall=part(new THREE.SphereGeometry(0.33,24,18),M.joint,0.02); ent.add(elbowBall);
    const fore=G(); ent.add(fore);
    const disc=part(new THREE.CylinderGeometry(0.37,0.37,0.14,36),M.joint,0.02); disc.position.y=-0.16; fore.add(disc);
    const ornament=part(new THREE.TorusGeometry(0.22,0.04,8,30).rotateX(Math.PI/2),M.dark,0.01); ornament.position.y=-0.08; fore.add(ornament);
    [[0.32,0.32,0.16,-0.32,M.shell],[0.305,0.305,0.17,-0.48,M.hatch],[0.31,0.25,0.17,-0.645,M.shell],[0.2,0.18,0.1,-0.78,M.joint]].forEach(([ra,rb,h,y,m])=>{
      const c=part(new THREE.CylinderGeometry(ra,rb,h,32),m,0.02); c.position.y=y; fore.add(c); });
    const podYaw=G(); ent.add(podYaw);
    const podBody=G(); podBody.position.y=-0.42; podYaw.add(podBody);
    const podProf=[[0,-0.36],[0.2,-0.34],[0.34,-0.25],[0.42,-0.08],[0.43,0.08],[0.38,0.24],[0.28,0.35],[0.2,0.4],[0,0.41]].map(q=>new THREE.Vector2(q[0],q[1]));
    const podGeo=new THREE.LatheGeometry(podProf,10); podGeo.scale(1,1,0.92);
    podBody.add(part(podGeo,M.shell,0.03));
    const podSeam=[]; for(let i=0;i<40;i++){ const a=i/40*Math.PI*2; podSeam.push(new V3(Math.sin(a)*0.395,-0.17,Math.cos(a)*0.395*0.92)); }
    podBody.add(inkLoop(podSeam,0.009,true));
    const collar=part(new THREE.CylinderGeometry(0.22,0.24,0.08,24),M.joint,0.012); collar.position.y=0.4; podBody.add(collar);
    const boltGeo=new THREE.SphereGeometry(0.022,8,6);
    for(let i=0;i<10;i++){ const a=i/10*Math.PI*2; const b=new THREE.Mesh(boltGeo,M.dark); b.position.set(Math.sin(a)*0.235,0.4,Math.cos(a)*0.235); podBody.add(b); }
    const lens=part(new THREE.CylinderGeometry(0.25,0.25,0.05,36).rotateX(Math.PI/2),M.plate,0.014); lens.position.set(0,0.06,0.375); podBody.add(lens);
    const faceImg=new THREE.Mesh(new THREE.CircleGeometry(0.25,36),style.mini); faceImg.position.set(0,0.06,0.4015); podBody.add(faceImg);
    const fingers=[
      buildFinger(podBody,{az:-0.42, lat:-0.62, br:0.3, by:-0.24, l1:0.36, l2:0.44, r:0.08, tip:'foot', polY:0.5}),
      buildFinger(podBody,{az: 0.42, lat:-0.62, br:0.3, by:-0.24, l1:0.36, l2:0.44, r:0.08, tip:'foot', polY:0.5}),
      buildFinger(podBody,{az: side*(Math.PI/2+0.25), lat:0.05, br:0.4, by:0.02, l1:0.18, l2:0.26, l3:0.3, r:0.068, tip:'thumb', polY:0.6, curl:0.06}),
      buildFinger(podBody,{az:-side*(Math.PI/2+0.25), lat:-0.15, br:0.38, by:-0.08, l1:0.3, l2:0.36, r:0.07, tip:'block', polY:0.45})
    ];
    return {side,k,sLocal,upper,elbowBall,fore,podYaw,podBody,fingers,
      rest:REST[k].hand.clone(), poleRest:REST[k].pole.clone(), ballOff:REST[k].ball.clone(), aimOff:REST[k].aim.clone(),
      target:new V3(), pole:new V3(), E:new V3(), W:new V3(), S:new V3()};
  }
  const arms=[buildArm(-1,'L'),buildArm(1,'R')];
  return {ent,root,hover,torso,orb,arms,opt,style, P:Object.assign({spin:0},FACE_DEF,BODY_DEF), T:{}};
}

/* ================= IK (spec section 6) ================= */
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
const fK=new V3(),fT=new V3(),fC=new V3(),fPole=new V3(),fRad=new V3(),_up=new V3(0,1,0),fK2=new V3(),fBend=new V3();
function solveFingers(a,grip){
  a.fingers.forEach(f=>{
    fRad.set(f.base.x,0,f.base.z).normalize();
    fC.copy(a.ballOff).addScaledVector(f.dirC,grip);
    fPole.copy(f.base).addScaledVector(fRad,0.7); fPole.y+=f.polY;
    ik2(f.base,fC,fPole,f.l1,f.l2+f.l3,fK,fT);
    orient(f.s1,f.base,fK,fPole); f.kn.position.copy(fK);
    if(f.s3){
      fK2.copy(fK).lerp(fT,f.l2/(f.l2+f.l3)); fBend.subVectors(fPole,fK2).normalize();
      fK2.addScaledVector(fBend,f.curl);
      orient(f.s2,fK,fK2,fPole); f.kn2.position.copy(fK2); orient(f.s3,fK2,fT,fPole);
    } else orient(f.s2,fK,fT,fPole);
    if(f.foot){ f.foot.position.copy(fT).addScaledVector(fRad,0.03); f.foot.position.y-=0.01; f.foot.quaternion.setFromUnitVectors(_up,fRad); }
  });
}
/* Arms stay in entity space (not parented to the torso). For dancing, the hand targets ride a "dance frame"
   that turns with the torso and bobs with the hover, so the hands travel with the moves. */
const tmp=new V3();
function applyArm(e,a){
  const P=e.P, k=a.k;
  e.torso.localToWorld(a.S.copy(a.sLocal)); e.ent.worldToLocal(a.S);
  const yawF=P.yaw*0.65+P.spin, cs=Math.cos(yawF), sn=Math.sin(yawF), dy=(P.hover-1.85)*0.9;
  const oy=P[k+'Oy'], lift=clamp((oy-0.9)/1.2,0,1);
  tmp.set(a.rest.x+P[k+'Ox'], a.rest.y+oy, a.rest.z+P[k+'Oz']);
  a.target.set(tmp.x*cs+tmp.z*sn, Math.max(tmp.y+dy,0.35), -tmp.x*sn+tmp.z*cs);
  // raised hands drop the pole so the elbow points out and down, as in the rig's wave state
  tmp.set(a.poleRest.x+P[k+'Px'], a.poleRest.y+P[k+'Py']-1.9*lift, a.poleRest.z+P[k+'Pz']+0.6*lift);
  a.pole.set(tmp.x*cs+tmp.z*sn, tmp.y+dy, -tmp.x*sn+tmp.z*cs);
  ik2(a.S,a.target,a.pole,LU,LF,a.E,a.W);
  orient(a.upper,a.S,a.E,a.pole); a.elbowBall.position.copy(a.E);
  orient(a.fore,a.E,a.W,a.pole);
  const yawT=Math.atan2(a.aimOff.x,a.aimOff.z)+yawF;
  a.yaw=(a.yaw===undefined)?yawT:a.yaw+Math.atan2(Math.sin(yawT-a.yaw),Math.cos(yawT-a.yaw))*0.25;
  a.podYaw.position.copy(a.W); a.podYaw.rotation.set(0,a.yaw,a.side*P[k+'Tw']);
  a.podYaw.updateMatrixWorld(true);
  solveFingers(a,P[k+'Grip']);
}

/* ================= 2D FACE (spec section 5: portals, no pupils, recede only) ================= */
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
function drawFace(t,P){
  const c=fctx, ca=hex(colA), cb=hex(colB);
  const bg=c.createRadialGradient(210,190,20,256,256,256); bg.addColorStop(0,'#7c7b82'); bg.addColorStop(.7,'#4a4950'); bg.addColorStop(1,'#2c2b30');
  c.fillStyle=bg; c.fillRect(0,0,FW,FW);
  const glide=clamp(P.eyeX/0.11,-1,1)*(PL.rx-EW/2-8);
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
function drawMini(P){
  const c=mctx, ca=hex(colA), cb=hex(colB);
  c.fillStyle='#f6f5f1'; c.fillRect(0,0,160,160);
  c.beginPath(); c.arc(80,80,70,0,Math.PI*2); c.lineWidth=9; c.strokeStyle='#17161b'; c.stroke();
  c.beginPath(); c.arc(80,80,58,0,Math.PI*2); c.lineWidth=2; c.strokeStyle='rgba(23,22,27,.25)'; c.stroke();
  const g=clamp(P.eyeX/0.11,-1,1)*8, H=60, W=18;
  const bar=(x,y,col)=>{ c.beginPath(); c.ellipse(x,y,17,4.5,0,0,Math.PI*2); c.fillStyle='#141317'; c.fill(); c.lineWidth=2.5; c.strokeStyle=col; c.stroke(); };
  const vL=H*(1-clamp(P.recedeR,0,1)), vR=H*(1-clamp(P.recedeL,0,1));
  const xL=60+g, xR=100+g, yTop=48, yBot=112;
  if(vL>1){ c.save(); c.beginPath(); c.rect(0,yTop,160,160); c.clip(); drawEye(c,xL,yTop+vL-H,W,H,cb,ca,0); c.restore(); }
  bar(60,yTop,cb); bar(100,yBot,ca);
  if(vR>1){ c.save(); c.beginPath(); c.rect(0,0,160,yBot); c.clip(); drawEye(c,xR,yBot-vR,W,H,ca,cb,0); c.restore(); }
  miniTex.needsUpdate=true;
}

/* ================= CREW ================= */
const CREW_DEF=[
  {style:'toon',   x:0,    z:0,    s:1},
  {style:'holo',   x:-4.7, z:-2.8, s:0.82},
  {style:'neon',   x:4.7,  z:-2.8, s:0.82},
  {style:'chrome', x:-8.6, z:-6.2, s:0.74},
  {style:'ink',    x:8.6,  z:-6.2, s:0.74}];
const labelsEl=document.getElementById('labels');
const crew=CREW_DEF.map((d,i)=>{
  d.ry=Math.atan2(-d.x,16-d.z)*0.8;
  const e=makeEntity(STYLES[d.style],d); e.i=i; e.mirror=d.x<0;
  e.label=document.createElement('span'); e.label.textContent=STYLES[d.style].label; labelsEl.appendChild(e.label);
  return e;
});
const hero=crew[0];

/* ================= LIGHTS ================= */
scene.add(new THREE.HemisphereLight(0xffffff,0x2a2836,0.45));
const key=new THREE.DirectionalLight(0xffffff,0.55); key.position.set(3,9,8); scene.add(key);
const washL=new THREE.DirectionalLight(0x00f5ff,0.5); washL.position.set(-8,4,6); scene.add(washL);
const washR=new THREE.DirectionalLight(0xff2d9b,0.5); washR.position.set(8,4,6); scene.add(washR);
const backL=new THREE.DirectionalLight(0xbf5fff,0.4); backL.position.set(0,5,-8); scene.add(backL);

/* ================= GROUND (spec section 9, plus dance-floor tiles, spot pools and kick shockwave) ================= */
const NS=8;
const spotP=[...Array(NS)].map(()=>new V3(0,0,0.001)), spotC=[...Array(NS)].map(()=>new V3());
const groundMat=new THREE.ShaderMaterial({
  uniforms:{ t:{value:0}, speed:{value:0.3}, glow:{value:0.85}, cA:{value:colA}, cB:{value:colB},
    pencil:{value:new THREE.Color('#34333f')}, floorC:{value:new THREE.Color('#0e0e13')}, sky:{value:SKY},
    h1:{value:new THREE.Vector2()}, h2:{value:new THREE.Vector2()}, ctr:{value:new THREE.Vector2()}, camXZ:{value:new THREE.Vector2()},
    spotP:{value:spotP}, spotC:{value:spotC}, kickAge:{value:9}, kickAmp:{value:0} },
  vertexShader:'varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.0); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
  fragmentShader:`
    uniform float t, speed, glow, kickAge, kickAmp; uniform vec3 cA, cB, pencil, floorC, sky; uniform vec2 h1, h2, ctr, camXZ;
    uniform vec3 spotP[${NS}]; uniform vec3 spotC[${NS}]; varying vec3 vP;
    float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
    float aa(float d,float w){ float fw=fwidth(d); return 1.0-smoothstep(w,w+fw*1.5,d); }
    void main(){
      vec2 p=vP.xz-ctr; float r=length(p); float a=atan(p.y,p.x);
      vec3 col=floorC*(0.92+0.08*hash(floor(vP.xz*90.0)));
      vec2 tile=abs(fract(vP.xz/1.6)-0.5); float tl=aa(min(0.5-tile.x,0.5-tile.y)*1.6,0.012);
      float m=smoothstep(0.75,1.2,r)*(1.0-smoothstep(3.6,7.0,r));
      col=mix(col,pencil,tl*0.45*(1.0-m*0.8));
      float sh=(1.0-smoothstep(0.0,1.7,r))*0.55+(1.0-smoothstep(0.0,0.55,length(vP.xz-h1)))*0.4+(1.0-smoothstep(0.0,0.55,length(vP.xz-h2)))*0.4;
      col*=1.0-min(sh,0.7);
      for(int k=0;k<${NS};k++){ vec3 s=spotP[k]; float dd=length(vP.xz-s.xy); col+=spotC[k]*(1.0-smoothstep(s.z*0.35,s.z,dd))*0.42; }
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
      float wr=1.0+kickAge*8.0; float swv=aa(abs(r-wr),0.06)*exp(-kickAge*2.2)*kickAmp;
      col=mix(col,mix(cA,cB,0.5+0.5*sin(a*2.0)),clamp(swv*0.8,0.0,1.0));
      float fog=smoothstep(14.0,32.0,length(vP.xz-camXZ));
      gl_FragColor=vec4(mix(col,sky,fog),1.0);
    }`,
  extensions:{derivatives:true}
});
scene.add(new THREE.Mesh(new THREE.PlaneGeometry(120,120).rotateX(-Math.PI/2),groundMat));

/* ================= TRUSS + MOVING-HEAD BEAMS ================= */
const truss=new THREE.Mesh(new THREE.BoxGeometry(24,0.22,0.22),basic('#1a1922')); truss.position.set(0,10.85,-4.2); scene.add(truss);
const beamGeo=new THREE.ConeGeometry(1,1,36,1,true); beamGeo.translate(0,-0.5,0);
const BEAM_VS='varying vec3 vN; varying vec3 vV; varying float vA; void main(){ vA=-position.y; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }';
const BEAM_FS='uniform vec3 col; uniform float inten; varying vec3 vN; varying vec3 vV; varying float vA; void main(){ float e=abs(dot(normalize(vN),normalize(vV))); float a=pow(e,2.2)*inten*(1.0-vA*0.75)*0.5; gl_FragColor=vec4(col,a); }';
const heads=[];
for(let i=0;i<NS;i++){
  const pos=new V3(-10.5+3*i,10.6,-4.2);
  const mat=new THREE.ShaderMaterial({uniforms:{col:{value:new THREE.Color()},inten:{value:0}},vertexShader:BEAM_VS,fragmentShader:BEAM_FS,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:DS});
  const beam=new THREE.Mesh(beamGeo,mat); beam.position.copy(pos); beam.frustumCulled=false; scene.add(beam);
  const lamp=new THREE.Mesh(new THREE.SphereGeometry(0.2,12,8),addBasic({color:new THREE.Color()})); lamp.position.copy(pos); scene.add(lamp);
  const housing=new THREE.Mesh(new THREE.BoxGeometry(0.5,0.45,0.5),basic('#222129')); housing.position.copy(pos).add(new V3(0,0.3,0)); scene.add(housing);
  heads.push({pos,beam,mat,lamp,aim:new V3(pos.x*0.6,0,1.5),goal:new V3()});
}

/* ================= LASERS ================= */
const laserGeo=new THREE.BoxGeometry(0.035,0.035,1); laserGeo.translate(0,0,0.5);
const emitters=[{pos:new V3(-6.5,0.9,-11),col:CYAN,dir:1},{pos:new V3(6.5,0.9,-11),col:MAG,dir:-1}].map(em=>{
  em.beams=[]; em.mat=addBasic({color:em.col.clone(),opacity:0});
  for(let k=0;k<7;k++){ const m=new THREE.Mesh(laserGeo,em.mat); m.position.copy(em.pos); m.scale.z=48; m.rotation.order='YXZ'; m.frustumCulled=false; scene.add(m); em.beams.push(m); }
  const box=new THREE.Mesh(new THREE.BoxGeometry(0.6,0.3,0.5),basic('#1c1b23')); box.position.copy(em.pos); scene.add(box);
  return em; });

/* ================= BACKDROP: giant portals with light pillars that mirror the lead's eyes =================
   Same portal rules in 3D: the pillar passes through the ring's centre, so the front arc covers it,
   it covers the back arc, and a clipping plane hides everything on the far side of the portal. */
function glowTex(){ const c=document.createElement('canvas'); c.width=c.height=128; const g=c.getContext('2d');
  const rg=g.createRadialGradient(64,64,0,64,64,64); rg.addColorStop(0,'rgba(255,255,255,1)'); rg.addColorStop(.35,'rgba(255,255,255,.35)'); rg.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=rg; g.fillRect(0,0,128,128); return new THREE.CanvasTexture(c); }
const GLOW=glowTex();
function bigPortal(cx,cy,cz,own,other,dir){
  const RX=3.0, RZ=1.25, PR_=0.62, LEN=4.6, HALF=LEN/2+PR_;
  const ell=[]; for(let i=0;i<96;i++){ const a=i/96*Math.PI*2; ell.push(new V3(Math.cos(a)*RX,0,Math.sin(a)*RZ)); }
  const curve=new THREE.CatmullRomCurve3(ell,true,'centripetal');
  const g=G(); g.position.set(cx,cy,cz); scene.add(g);
  const holeM=new THREE.Mesh(new THREE.CircleGeometry(1,64).rotateX(-Math.PI/2),basic('#040406',DS)); holeM.scale.set(RX,1,RZ); g.add(holeM);
  const inkRing=new THREE.Mesh(new THREE.TubeGeometry(curve,192,0.11,8,true),basic('#141317')); g.add(inkRing);
  const rimMat=new THREE.MeshBasicMaterial({color:own.clone()});
  const rim=new THREE.Mesh(new THREE.TubeGeometry(curve,192,0.07,8,true),rimMat); g.add(rim);
  const haloMat=addBasic({color:own.clone(),opacity:0.25});
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve,192,0.32,8,true),haloMat));
  const plane=new THREE.Plane(new V3(0,dir,0),-dir*cy);
  const pil=G(); scene.add(pil);
  const capGeo=new THREE.CapsuleGeometry(PR_,LEN,8,24);
  const mk=c=>new THREE.MeshBasicMaterial({color:c,clippingPlanes:[plane]});
  const ownM=mk(own.clone()), otherM=mk(other.clone()), coreM=mk(new THREE.Color('#ffffff'));
  const a=new THREE.Mesh(capGeo,ownM); a.position.set(-PR_*2*0.11,0,0); pil.add(a);
  const b=new THREE.Mesh(capGeo,otherM); b.position.set(PR_*2*0.11,0,0.02); pil.add(b);
  const core=new THREE.Mesh(capGeo,coreM); core.scale.set(0.8,1,0.8); core.position.z=0.3; pil.add(core);
  const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:GLOW,color:own.clone(),transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:0.5}));
  glow.position.set(cx,cy+dir*2.6,cz-0.8); glow.scale.set(7,9,1); scene.add(glow);
  return {g,pil,cx,cy,cz,dir,HALF,RX,PR_,rimMat,haloMat,glow,ownM,otherM,
    set(vis,glide,pulse){ this.pil.visible=vis>0.02;
      this.pil.position.set(cx+glide*(RX-PR_-0.35),cy+dir*(vis-HALF),cz);
      this.haloMat.opacity=0.18+0.55*pulse; this.glow.material.opacity=0.25+0.5*pulse*Math.min(1,vis/2); }};
}
const portalLo=bigPortal(-3.2,2.2,-15,colA,colB,1), portalHi=bigPortal(3.2,8.0,-15,colB,colA,-1);

/* circular spectrum around the backdrop */
const SPEC_N=72, SPEC_C=new V3(0,5.1,-16.2), SPEC_R=6.6;
const specMesh=new THREE.InstancedMesh(new THREE.BoxGeometry(0.13,1,0.13).translate(0,0.5,0),addBasic({opacity:0.9}),SPEC_N);
specMesh.frustumCulled=false; scene.add(specMesh);
const _o3=new THREE.Object3D(), _c=new THREE.Color();
for(let j=0;j<SPEC_N;j++){ const u=j/SPEC_N; const k=0.5-0.5*Math.cos(u*Math.PI*2); _c.copy(CYAN).lerp(VIO,Math.min(1,k*2)); if(k>0.5) _c.copy(VIO).lerp(MAG,(k-0.5)*2); specMesh.setColorAt(j,_c); }
const specVals=new Float32Array(SPEC_N);

/* dust */
const DN=reduce?200:520;
const dustGeo=new THREE.BufferGeometry(), dPos=new Float32Array(DN*3), dCol=new Float32Array(DN*3), dSp=new Float32Array(DN);
for(let i=0;i<DN;i++){ dPos[i*3]=(Math.random()-0.5)*40; dPos[i*3+1]=Math.random()*14; dPos[i*3+2]=-18+Math.random()*26; dSp[i]=0.15+Math.random()*0.5;
  const c=[CYAN,MAG,WHITE,VIO][i%4]; dCol[i*3]=c.r; dCol[i*3+1]=c.g; dCol[i*3+2]=c.b; }
dustGeo.setAttribute('position',new THREE.BufferAttribute(dPos,3)); dustGeo.setAttribute('color',new THREE.BufferAttribute(dCol,3));
const dustMat=new THREE.PointsMaterial({size:0.07,vertexColors:true,transparent:true,opacity:0.7,depthWrite:false,blending:THREE.AdditiveBlending});
scene.add(new THREE.Points(dustGeo,dustMat));

/* ================= MUSIC: "Portal Pulse", synthesized with Web Audio (CC0) ================= */
const BPM=128, SPB=60/BPM, S16=SPB/4;
const SECTIONS=[['intro','Intro',8],['build','Build',8],['drop','Drop',16],['break','Breakdown',8],['build','Build',4],['drop2','Drop',16],['outro','Outro',4]];
let acc=0; const SEC=SECTIONS.map(([kind,name,bars])=>{ const o={kind,name,bars,start:acc}; acc+=bars; return o; });
const TOTAL_BARS=acc, TOTAL=acc*16;
function secAt(bar){ bar=((bar%TOTAL_BARS)+TOTAL_BARS)%TOTAL_BARS; for(const s of SEC) if(bar<s.start+s.bars) return s; return SEC[0]; }
const PROG=[[57,60,64],[53,57,60],[55,60,64],[55,59,62]], ROOT=[45,41,48,43];
const MEL=[[76,0,0,72,0,0,74,0,76,0,0,79,0,0,76,0],[77,0,0,76,0,0,72,0,74,0,0,72,0,0,69,0],[76,0,0,72,0,0,74,0,76,0,0,79,0,0,81,0],[79,0,0,74,0,0,71,0,74,0,0,76,0,0,74,0]];
const STAB=new Set([0,3,6,10,13]);
const arpNote=(ch,i)=>{ const n=[ch[0],ch[1],ch[2],ch[0]+12,ch[2],ch[1],ch[0]+12,ch[1]+12]; return n[i%8]+12; };
function kickOn(kind,barIn,bars){
  if(kind==='intro') return barIn>=2;
  if(kind==='build'||kind==='outro') return barIn<bars-1;
  return kind==='drop'||kind==='drop2';
}
const mtof=m=>440*Math.pow(2,(m-69)/12);

let AC=null, master, pump, drumBus, revSend, dlySend, analyser, noiseBuf, fdata;
function initAudio(){
  if(AC) return;
  AC=new (window.AudioContext||window.webkitAudioContext)();
  const comp=AC.createDynamicsCompressor(); comp.threshold.value=-14; comp.knee.value=8; comp.ratio.value=4; comp.attack.value=0.003; comp.release.value=0.15;
  master=AC.createGain(); master.gain.value=+document.getElementById('vol').value;
  analyser=AC.createAnalyser(); analyser.fftSize=1024; analyser.smoothingTimeConstant=0.6; fdata=new Uint8Array(analyser.frequencyBinCount);
  master.connect(comp); comp.connect(analyser); analyser.connect(AC.destination);
  pump=AC.createGain(); pump.connect(master);
  drumBus=AC.createGain(); drumBus.gain.value=0.9; drumBus.connect(master);
  const len=Math.floor(AC.sampleRate*2.4), ir=AC.createBuffer(2,len,AC.sampleRate);
  for(let ch=0;ch<2;ch++){ const d=ir.getChannelData(ch); for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*Math.pow(1-i/len,3.2); }
  const rev=AC.createConvolver(); rev.buffer=ir; revSend=AC.createGain(); revSend.gain.value=0.3; const revRet=AC.createGain(); revRet.gain.value=0.5;
  revSend.connect(rev); rev.connect(revRet); revRet.connect(master);
  const dly=AC.createDelay(2); dly.delayTime.value=SPB*0.75; const fb=AC.createGain(); fb.gain.value=0.36; const dlp=AC.createBiquadFilter(); dlp.type='lowpass'; dlp.frequency.value=3500;
  dlySend=AC.createGain(); dlySend.gain.value=0.35; const dlyOut=AC.createGain(); dlyOut.gain.value=0.5;
  dlySend.connect(dly); dly.connect(dlp); dlp.connect(fb); fb.connect(dly); dlp.connect(dlyOut); dlyOut.connect(master);
  noiseBuf=AC.createBuffer(1,AC.sampleRate*2,AC.sampleRate); const nd=noiseBuf.getChannelData(0); for(let i=0;i<nd.length;i++) nd[i]=Math.random()*2-1;
}
function noiseSrc(t,dur){ const s=AC.createBufferSource(); s.buffer=noiseBuf; s.loop=true; s.start(t,Math.random()*1.5); s.stop(t+dur); return s; }
function duck(t){ const g=pump.gain; g.cancelScheduledValues(t); g.setValueAtTime(0.25,t); g.linearRampToValueAtTime(1,t+SPB*0.8); }
function kick(t,v){
  const o=AC.createOscillator(), g=AC.createGain(); o.type='sine';
  o.frequency.setValueAtTime(170,t); o.frequency.exponentialRampToValueAtTime(50,t+0.09); o.frequency.exponentialRampToValueAtTime(42,t+0.35);
  g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(v,t+0.003); g.gain.setValueAtTime(v,t+0.04); g.gain.exponentialRampToValueAtTime(0.001,t+0.42);
  o.connect(g); g.connect(drumBus); o.start(t); o.stop(t+0.45);
  const n=noiseSrc(t,0.03), f=AC.createBiquadFilter(), ng=AC.createGain(); f.type='highpass'; f.frequency.value=1800;
  ng.gain.setValueAtTime(0.22*v,t); ng.gain.exponentialRampToValueAtTime(0.001,t+0.02); n.connect(f); f.connect(ng); ng.connect(drumBus);
  duck(t);
}
function clap(t,v){
  const n=noiseSrc(t,0.4), f=AC.createBiquadFilter(), g=AC.createGain(); f.type='bandpass'; f.frequency.value=1500; f.Q.value=0.9;
  g.gain.setValueAtTime(0,t);
  for(let k=0;k<3;k++){ const tk=t+k*0.012; g.gain.setValueAtTime(v,tk); g.gain.linearRampToValueAtTime(v*0.2,tk+0.01); }
  g.gain.setValueAtTime(v*0.9,t+0.036); g.gain.exponentialRampToValueAtTime(0.001,t+0.24);
  n.connect(f); f.connect(g); g.connect(drumBus); g.connect(revSend);
}
function snare(t,v){
  const n=noiseSrc(t,0.16), f=AC.createBiquadFilter(), g=AC.createGain(); f.type='bandpass'; f.frequency.value=2200; f.Q.value=0.7;
  g.gain.setValueAtTime(v,t); g.gain.exponentialRampToValueAtTime(0.001,t+0.12); n.connect(f); f.connect(g); g.connect(drumBus); g.connect(revSend);
  const o=AC.createOscillator(), og=AC.createGain(); o.type='triangle'; o.frequency.setValueAtTime(200,t); o.frequency.exponentialRampToValueAtTime(150,t+0.06);
  og.gain.setValueAtTime(v*0.6,t); og.gain.exponentialRampToValueAtTime(0.001,t+0.08); o.connect(og); og.connect(drumBus); o.start(t); o.stop(t+0.1);
}
function hat(t,v,open){
  const n=noiseSrc(t,open?0.3:0.06), f=AC.createBiquadFilter(), g=AC.createGain(); f.type='highpass'; f.frequency.value=7600;
  g.gain.setValueAtTime(v,t); g.gain.exponentialRampToValueAtTime(0.001,t+(open?0.2:0.04)); n.connect(f); f.connect(g); g.connect(drumBus);
}
function bass(t,m,dur,v){
  const f=AC.createBiquadFilter(), g=AC.createGain(); f.type='lowpass'; f.Q.value=7;
  f.frequency.setValueAtTime(2400,t); f.frequency.exponentialRampToValueAtTime(260,t+dur*0.9);
  g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(v,t+0.006); g.gain.setValueAtTime(v,t+dur*0.6); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
  [-7,7].forEach(c=>{ const o=AC.createOscillator(); o.type='sawtooth'; o.frequency.value=mtof(m); o.detune.value=c; o.connect(f); o.start(t); o.stop(t+dur+0.02); });
  f.connect(g); g.connect(pump);
  const sub=AC.createOscillator(), sg=AC.createGain(); sub.type='sine'; sub.frequency.value=mtof(m-12);
  sg.gain.setValueAtTime(0.0001,t); sg.gain.exponentialRampToValueAtTime(v*0.9,t+0.006); sg.gain.exponentialRampToValueAtTime(0.001,t+dur);
  sub.connect(sg); sg.connect(pump); sub.start(t); sub.stop(t+dur+0.02);
}
function saws(t,notes,dur,v,cut,o){
  o=o||{}; const f=AC.createBiquadFilter(), g=AC.createGain(); f.type='lowpass'; f.Q.value=1.2;
  if(o.sweep){ f.frequency.setValueAtTime(cut*0.4,t); f.frequency.linearRampToValueAtTime(cut,t+dur*0.7); }
  else { f.frequency.setValueAtTime(cut,t); f.frequency.exponentialRampToValueAtTime(Math.max(cut*0.35,300),t+dur); }
  const a=o.attack||0.005, r=o.release||0.1;
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(v,t+a); g.gain.setValueAtTime(v,t+Math.max(a,dur-r)); g.gain.linearRampToValueAtTime(0,t+dur);
  const det=[-16,-8,0,8,16], per=1/(notes.length*det.length);
  notes.forEach(m=>det.forEach((c,j)=>{
    const os=AC.createOscillator(); os.type='sawtooth'; os.frequency.value=mtof(m); os.detune.value=c+(Math.random()-0.5)*4;
    const og=AC.createGain(); og.gain.value=per; os.connect(og);
    if(AC.createStereoPanner){ const p=AC.createStereoPanner(); p.pan.value=(j-2)*0.3; og.connect(p); p.connect(f); } else og.connect(f);
    os.start(t); os.stop(t+dur+0.05); }));
  f.connect(g); g.connect(pump); g.connect(revSend);
}
function pluck(t,m,v,cut){
  const o=AC.createOscillator(), f=AC.createBiquadFilter(), g=AC.createGain(); o.type='square'; o.frequency.value=mtof(m);
  f.type='lowpass'; f.Q.value=4; f.frequency.setValueAtTime(cut,t); f.frequency.exponentialRampToValueAtTime(400,t+0.18);
  g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(v,t+0.004); g.gain.exponentialRampToValueAtTime(0.001,t+0.26);
  o.connect(f); f.connect(g); g.connect(pump); g.connect(dlySend); o.start(t); o.stop(t+0.3);
}
function lead(t,m,dur,v){
  const f=AC.createBiquadFilter(), g=AC.createGain(); f.type='lowpass'; f.frequency.value=3200; f.Q.value=2;
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(v,t+0.01); g.gain.setValueAtTime(v,t+dur*0.7); g.gain.linearRampToValueAtTime(0,t+dur);
  [-10,0,10].forEach(c=>{ const o=AC.createOscillator(); o.type='sawtooth'; o.frequency.value=mtof(m); o.detune.value=c; o.connect(f); o.start(t); o.stop(t+dur+0.03); });
  f.connect(g); g.connect(pump); g.connect(dlySend); g.connect(revSend);
}
function riser(t,dur){
  const n=noiseSrc(t,dur+0.1), f=AC.createBiquadFilter(), g=AC.createGain(); f.type='bandpass'; f.Q.value=1.5;
  f.frequency.setValueAtTime(300,t); f.frequency.exponentialRampToValueAtTime(9000,t+dur);
  g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(0.3,t+dur); g.gain.linearRampToValueAtTime(0,t+dur+0.05);
  n.connect(f); f.connect(g); g.connect(master); g.connect(revSend);
  const o=AC.createOscillator(), og=AC.createGain(); o.type='sawtooth'; o.frequency.setValueAtTime(110,t); o.frequency.exponentialRampToValueAtTime(880,t+dur);
  og.gain.setValueAtTime(0.0001,t); og.gain.exponentialRampToValueAtTime(0.045,t+dur); og.gain.linearRampToValueAtTime(0,t+dur+0.05);
  o.connect(og); og.connect(master); o.start(t); o.stop(t+dur+0.1);
}
function impact(t,v){
  const n=noiseSrc(t,2.6), f=AC.createBiquadFilter(), g=AC.createGain(); f.type='lowpass';
  f.frequency.setValueAtTime(7000,t); f.frequency.exponentialRampToValueAtTime(150,t+2.2);
  g.gain.setValueAtTime(v,t); g.gain.exponentialRampToValueAtTime(0.001,t+2.4); n.connect(f); f.connect(g); g.connect(master); g.connect(revSend);
  const o=AC.createOscillator(), og=AC.createGain(); o.type='sine'; o.frequency.setValueAtTime(75,t); o.frequency.exponentialRampToValueAtTime(32,t+1.4);
  og.gain.setValueAtTime(v*1.1,t); og.gain.exponentialRampToValueAtTime(0.001,t+1.6); o.connect(og); og.connect(master); o.start(t); o.stop(t+1.7);
}
function schedStep(step,t){
  const s=step%TOTAL, bar=Math.floor(s/16), i=s%16, sec=secAt(bar), barIn=bar-sec.start, k=sec.kind;
  const ch=PROG[bar%4], root=ROOT[bar%4], last=barIn===sec.bars-1;
  if(i%4===0&&kickOn(k,barIn,sec.bars)) kick(t,0.95);
  if(k==='intro'){
    if(i===0) saws(t,ch,SPB*4,0.16,1100+barIn*120,{attack:0.3,release:0.5});
    if(i%4===2) hat(t,0.16,false);
    if(barIn>=2) pluck(t,arpNote(ch,i),0.08,1500+barIn*200);
    if(barIn>=4){ if(i===4||i===12) clap(t,0.5); if(i%2===1) hat(t,0.05,false); if(i%4===2) bass(t,root,S16*1.6,0.3); }
  } else if(k==='build'){
    const p=(barIn*16+i)/(sec.bars*16);
    if(barIn===0&&i===0) riser(t,sec.bars*4*SPB-SPB);
    if(i===0) saws(t,ch,SPB*4,0.12,900+2600*p,{attack:0.2,release:0.4});
    if(!(last&&i>=12)){
      const q=p<0.5?4:p<0.75?2:1;
      if(i%q===0) snare(t,0.16+0.5*p);
      pluck(t,arpNote(ch,i),0.06+0.06*p,1200+5000*p);
      if(i%2===0) hat(t,0.05+0.08*p,false);
      if(i%4===2&&p<0.75) bass(t,root,S16*1.6,0.2+0.12*p);
    }
  } else if(k==='drop'||k==='drop2'){
    if(barIn===0&&i===0) impact(t,0.75);
    if(i===4||i===12) clap(t,0.6);
    if(i%4===2){ hat(t,0.2,true); bass(t,root,S16*1.7,0.42); } else hat(t,0.06,false);
    if(STAB.has(i)) saws(t,ch.map(n=>n+12),S16*1.7,0.34,5200,{});
    if(k==='drop2'){ const m=MEL[bar%4][i]; if(m) lead(t,m,S16*2.6,0.12); }
    if(barIn%8===7&&i>=12) snare(t,0.3+0.08*(i-12));
  } else if(k==='break'){
    if(barIn===0&&i===0) impact(t,0.35);
    if(i===0) saws(t,ch,SPB*4,0.17,700+300*barIn,{attack:0.5,release:0.7});
    if(barIn>=4||i%2===0) pluck(t,arpNote(ch,i),0.07,1400+barIn*250);
    if(barIn>=4&&i%4===2) hat(t,0.07,false);
  } else {
    if(i===0) saws(t,ch,SPB*4,0.15,Math.max(500,1400-250*barIn),{attack:0.1,release:0.8});
    if(barIn<2){ if(i===4||i===12) clap(t,0.4); if(i%4===2) hat(t,0.14,true); }
    if(i%2===0) pluck(t,arpNote(ch,i),0.06,1500);
  }
}
let mode='none', synthOn=false, playing=false, started=false, stepIdx=0, nextStepTime=0, t0=0, audioEl=null, mediaSrc=null, trackName='';
function startSynth(){ stepIdx=0; nextStepTime=AC.currentTime+0.08; t0=nextStepTime; synthOn=true; mode='synth'; }
setInterval(()=>{
  if(!AC||!synthOn||AC.state!=='running') return;
  if(nextStepTime<AC.currentTime-0.05){ const n=Math.ceil((AC.currentTime-nextStepTime)/S16); stepIdx+=n; nextStepTime+=n*S16; }
  while(nextStepTime<AC.currentTime+0.12){ schedStep(stepIdx,nextStepTime); stepIdx++; nextStepTime+=S16; }
},25);

/* ================= ANALYSIS + CLOCK ================= */
let level=0, bassLv=0, highs=0, bassRaw=0;
const BANDS=SPEC_N/2, bandV=new Float32Array(BANDS);
function analyse(dt,t){
  const live=AC&&playing&&AC.state==='running';
  if(live){
    analyser.getByteFrequencyData(fdata);
    let s=0; for(let i=2;i<300;i++) s+=fdata[i]; const lv=s/(298*255);
    let bs=0; for(let i=1;i<4;i++) bs+=fdata[i]; bassRaw=bs/(3*255);
    let hs=0; for(let i=120;i<300;i++) hs+=fdata[i]; const hv=hs/(180*255);
    level+=(lv*1.6-level)*0.25; bassLv+=(bassRaw-bassLv)*0.35; highs+=(hv*2-highs)*0.3;
    for(let j=0;j<BANDS;j++){ const a=Math.floor(2*Math.pow(200,j/BANDS)), b=Math.max(a+1,Math.floor(2*Math.pow(200,(j+1)/BANDS)));
      let m=0; for(let i=a;i<b&&i<fdata.length;i++) m=Math.max(m,fdata[i]); const v=m/255;
      bandV[j]+= (v-bandV[j])*(v>bandV[j]?0.6:0.15); }
  } else {
    level*=0.95; bassLv*=0.9; highs*=0.9; bassRaw=0;
    for(let j=0;j<BANDS;j++){ const v=0.12+0.08*Math.sin(t*1.3+j*0.5); bandV[j]+=(v-bandV[j])*0.05; }
  }
}
const CL={t:0,beat:0,kind:'idle',name:'Ready',barIn:0,bars:16,bar:0,bib:0,prog:0,lastBeat:false,kicking:false,down:0,flash:0,level:0};
const TB={b:0,len:SPB,lastOn:-9,iois:[],fluxAvg:0,prev:0,energy:0,peak:0.0001,kind:'intro',pend:'intro',pendT:0,lastFlash:-9};
function trackClock(dt,t,c){
  TB.b+=dt/TB.len;
  const flux=Math.max(0,bassRaw-TB.prev); TB.prev=bassRaw; TB.fluxAvg+=(flux-TB.fluxAvg)*0.08;
  let onset=false;
  if(flux>TB.fluxAvg*2.2+0.02&&bassRaw>0.25&&t-TB.lastOn>0.28){
    const d=t-TB.lastOn;
    if(d>0.25&&d<1.6){ let x=d; while(x<0.375) x*=2; while(x>0.75) x/=2; TB.iois.push(x); if(TB.iois.length>12) TB.iois.shift();
      const srt=[...TB.iois].sort((a,b)=>a-b); TB.len+=(srt[srt.length>>1]-TB.len)*0.3; }
    TB.lastOn=t; onset=true;
    const ph=TB.b%1; TB.b+= ph>0.5 ? (1-ph)*0.6 : -ph*0.6;
  }
  TB.energy+=(level-TB.energy)*(1-Math.exp(-dt/1.2)); TB.peak=Math.max(TB.peak*Math.exp(-dt/40),TB.energy);
  const r=TB.energy/TB.peak, want=r>0.78?'drop':r<0.45?'break':'intro';
  if(want!==TB.pend){ TB.pend=want; TB.pendT=t; } else if(want!==TB.kind&&t-TB.pendT>1.5) TB.kind=want;
  c.beat=TB.b; c.kind=TB.kind; c.bars=16; c.barIn=Math.floor(TB.b/4)%16; c.bib=Math.floor(TB.b)%4; c.prog=0; c.lastBeat=false;
  c.kicking=t-TB.lastOn<1.2; c.ph=TB.b%1; c.down=c.kicking?Math.exp(-(t-TB.lastOn)*SPB*10):0;
  c.flash=0; if(onset&&TB.kind==='drop'&&t-TB.lastFlash>0.45){ TB.lastFlash=t; }
  if(TB.kind==='drop') c.flash=Math.exp(-(t-TB.lastFlash)*28);
  c.name=TB.kind==='drop'?'Peak':TB.kind==='break'?'Chill':'Groove';
  c.meta='≈ '+Math.round(60/TB.len)+' BPM · '+trackName;
}
function clock(dt,t){
  const c=CL; c.t=t; c.level=level;
  if(mode==='synth'&&started){
    const heard=AC.currentTime-(AC.outputLatency||0);
    const pos=Math.max(0,(heard-t0)/S16), step=Math.floor(pos), s=step%TOTAL, bar=Math.floor(s/16), sec=secAt(bar), i16=s%16;
    c.beat=pos/4; c.kind=sec.kind; c.name=sec.name; c.barIn=bar-sec.start; c.bars=sec.bars; c.bar=bar; c.bib=i16>>2;
    c.prog=(c.barIn*16+i16+(pos-step))/(sec.bars*16);
    c.lastBeat=sec.kind==='build'&&c.barIn===sec.bars-1&&c.bib===3;
    c.kicking=kickOn(sec.kind,c.barIn,sec.bars)&&!c.lastBeat;
    c.ph=c.beat%1; c.down=c.kicking?Math.exp(-c.ph*5):0;
    c.flash=((c.kind==='drop'||c.kind==='drop2')&&c.barIn<2&&c.kicking)?Math.exp(-c.ph*SPB*14):0;
    c.meta='bar '+(bar+1)+' / '+TOTAL_BARS+' · 128 BPM';
  } else if(mode==='track'&&started){ trackClock(dt,t,c); }
  else { c.kind='idle'; c.name='Ready'; c.beat=t*BPM/60; c.ph=c.beat%1; c.bib=Math.floor(c.beat)%4; c.kicking=false; c.down=0; c.flash=0; c.barIn=0; c.meta='128 BPM · press start'; }
  return c;
}

/* ================= CHOREOGRAPHY ================= */
const B0=1.85, DELAY=[0,0.125,0.125,0.25,0.25];
function choreo(T,c,i){
  Object.assign(T,FACE_DEF,BODY_DEF); T.spin=0;
  const drop=c.kind==='drop'||c.kind==='drop2';
  const b=c.beat-(drop?DELAY[i]:0), ph=b-Math.floor(b), bib=((Math.floor(b)%4)+4)%4;
  const down=c.kicking?Math.exp(-ph*5):0, sw=Math.sin(Math.PI*b), L=c.level;
  switch(c.kind){
  case 'idle':
    T.hover=B0+Math.sin(c.t*1.3)*0.045; T.yaw=Math.sin(c.t*0.27)*0.08; T.pitch=0.03+Math.sin(c.t*0.6)*0.015; T.roll=Math.sin(c.t*0.41)*0.02;
    T.eyeX=n1(c.t*0.45)*0.035; break;
  case 'intro': case 'outro':
    T.hover=B0+0.05-0.11*down; T.pitch=0.04+0.07*down; T.yaw=0.12*Math.sin(Math.PI*b/2); T.roll=0.04*sw;
    T.LOz=0.28*sw; T.ROz=-0.28*sw; T.LOy=T.ROy=0.1+0.18*down; T.LGrip=T.RGrip=0.25+0.07*down; T.LTw=0.15*sw; T.RTw=-0.15*sw;
    T.eyeX=0.05*Math.sin(Math.PI*b/2); T.wave=0.012+0.06*L; T.ring=0.35; T.glow=0.8+0.35*down;
    if(c.kind==='outro'&&c.barIn>=c.bars-2){ // goodbye: the rig's wave, right hand up at 8.5 Hz
      T.ROx=-0.4+Math.sin(c.t*8.5)*0.32; T.ROy=2.35; T.ROz=0.5; T.RGrip=0.38; T.RTw=Math.sin(c.t*8.5+0.6)*0.35; T.roll=-0.07; T.yaw=0.1; T.ROz=0.5; T.wave=0.03+0.06*Math.abs(Math.sin(c.t*7.3)); }
    break;
  case 'build': {
    const p=c.prog, jit=Math.sin(c.t*38)*0.025*p*p;
    T.hover=B0+0.22*p-0.08*down; T.pitch=0.03-0.08*p+0.05*down; T.yaw=jit; T.roll=jit*0.6+0.03*sw;
    T.LOy=T.ROy=0.2+2.0*p; T.LOx=0.3*p; T.ROx=-0.3*p; T.LOz=T.ROz=0.35*p;
    T.LGrip=T.RGrip=0.2+0.2*p; T.LTw=0.35*p*Math.sin(c.t*(6+18*p)); T.RTw=-T.LTw;
    T.recedeL=T.recedeR=-0.08*p; T.eyeX=jit*2.5; T.wave=0.012+0.03*p+0.06*L; T.ring=0.4+1.6*p; T.glow=0.8+0.6*p;
    if(c.lastBeat){ // crouch and hide the eyes before the drop
      T.hover=B0-0.24; T.pitch=0.24; T.LOy=T.ROy=-0.05; T.LOx=0.85; T.ROx=-0.85; T.LOz=T.ROz=0.55; T.LGrip=T.RGrip=0.13; T.LTw=T.RTw=0;
      T.recedeL=T.recedeR=1.05; T.ring=0.05; T.glow=0.3; T.wave=0.002; T.yaw=0; T.roll=0; }
    break; }
  case 'drop': case 'drop2': {
    const moves=c.kind==='drop2'?['wave','pump','point','alt']:['pump','alt','twist','point'];
    const mv=moves[Math.floor(c.barIn/2)%4];
    T.hover=B0+0.1-0.2*down; T.pitch=0.02+0.08*down;
    T.recedeL=T.recedeR=-0.08; T.eyeX=0.08*sw; T.wave=0.02+0.09*L; T.ring=1.25; T.glow=0.95+0.5*down;
    if(mv==='pump'){ const up=Math.exp(-ph*3.2); T.LOy=T.ROy=0.45+1.75*up; T.LOx=0.55; T.ROx=-0.55; T.LOz=T.ROz=0.45; T.LGrip=T.RGrip=0.14+0.12*(1-up); T.pitch-=0.07*up; }
    else if(mv==='alt'){ const ev=bib%2===0; T.LOy=ev?2.1:0.15; T.ROy=ev?0.15:2.1; T.LOx=ev?0.3:0.1; T.ROx=ev?-0.1:-0.3; T.LOz=T.ROz=0.3;
      T.LGrip=ev?0.4:0.18; T.RGrip=ev?0.18:0.4; T.roll=ev?-0.13:0.13; T.LTw=ev?0.3*Math.sin(c.t*9):0; T.RTw=ev?0:0.3*Math.sin(c.t*9); T.eyeX=ev?-0.08:0.08; }
    else if(mv==='twist'){ T.yaw=0.5*sw; T.roll=0.1*sw; T.LOx=-0.25; T.ROx=0.25; T.LOy=T.ROy=0.5+0.25*down; T.LOz=T.ROz=0.25; T.LTw=0.3*sw; T.RTw=-0.3*sw; }
    else if(mv==='point'){ const right=(c.barIn%2)===0, up=(bib%2)===0;
      const ox=up?0.45:-0.7, oy=up?2.45:-0.05, oz=up?0.9:0.6; // pointing arm, written for the right side
      if(right){ T.ROx=ox; T.ROy=oy; T.ROz=oz; T.RGrip=0.13; T.LOx=0.35; T.LOy=0.25; T.LOz=-0.15; T.LGrip=0.16; }
      else     { T.LOx=-ox; T.LOy=oy; T.LOz=oz; T.LGrip=0.13; T.ROx=-0.35; T.ROy=0.25; T.ROz=-0.15; T.RGrip=0.16; }
      T.roll=(right?1:-1)*(up?0.12:-0.04); T.yaw=(right?1:-1)*(up?0.15:-0.05); }
    else { const s=Math.sin(Math.PI*b/2); T.LOy=T.ROy=2.25; T.LOx=0.25+0.6*s; T.ROx=-0.25+0.6*s; T.LOz=T.ROz=0.3;
      T.LGrip=T.RGrip=0.4; T.roll=-0.12*s; T.yaw=0.1*s; T.LTw=T.RTw=0.35*s; T.hover=B0+0.08-0.12*down; }
    if(c.barIn%2===1&&bib===1&&ph<0.3){ const k=Math.sin(ph/0.3*Math.PI)*1.05; T.recedeL+=k; T.recedeR+=k; } // beat-synced blink, recede style only
    if(c.barIn%8===7&&bib>=2) T.spin=Math.PI*2*sm((bib-2+ph)/2);
    break; }
  case 'break': {
    const s8=Math.sin(b*Math.PI/8), s4=Math.sin(b*Math.PI/4), s2=Math.sin(b*Math.PI/2);
    T.hover=B0+0.22+0.06*s4; T.pitch=-0.06; T.roll=0.08*s8; T.yaw=0.25*s8;
    T.LOy=0.9+0.35*s4+0.25*s2; T.ROy=0.9+0.35*s4-0.25*s2; T.LOx=-0.25; T.ROx=0.25; T.LOz=T.ROz=0.35;
    T.LGrip=T.RGrip=0.36; T.LTw=0.25*s4; T.RTw=-0.25*s4;
    T.recedeL=T.recedeR=-0.06; T.eyeX=0.06*s8; T.ring=0.12; T.glow=1.1; T.wave=0.01+0.05*L; break; }
  }
}
function mirrorT(T){
  ['Ox','Oy','Oz','Px','Py','Pz','Grip','Tw'].forEach(s=>{ const v=T['L'+s]; T['L'+s]=T['R'+s]; T['R'+s]=v; });
  T.LOx=-T.LOx; T.ROx=-T.ROx; T.LPx=-T.LPx; T.RPx=-T.RPx; T.yaw=-T.yaw; T.roll=-T.roll; T.spin=-T.spin; T.eyeX=-T.eyeX;
}
let nextBlink=2.5, blinkT=-1, blinkWhich=0;
function randomBlink(T,c,dt){
  if(c.kind==='drop'||c.kind==='drop2'||c.lastBeat) return;
  if(c.t>nextBlink&&blinkT<0){ blinkT=0; blinkWhich=Math.random()<0.25?(Math.random()<0.5?1:2):0; }
  if(blinkT>=0){ blinkT+=dt; const k=Math.sin(Math.min(blinkT/0.26,1)*Math.PI);
    if(blinkWhich!==2) T.recedeL+=k*1.05; if(blinkWhich!==1) T.recedeR+=k*1.05;
    if(blinkT>0.26){ blinkT=-1; nextBlink=c.t+2.8+Math.random()*3.5; } }
}
const RATE={hover:14,yaw:9,pitch:10,roll:10,LOx:11,LOy:11,LOz:11,ROx:11,ROy:11,ROz:11,LGrip:12,RGrip:12,LTw:10,RTw:10,recedeL:16,recedeR:16,eyeX:9,wave:10,ring:3,glow:8};

/* ================= LIGHT SHOW ================= */
const tA=new V3(), tB=new V3(), _dir=new V3(), _negY=new V3(0,-1,0);
function scheme(c){
  switch(c.kind){
    case 'build': return [VIO,WHITE,0.35+0.65*c.prog];
    case 'drop': case 'drop2': return (Math.floor(c.beat)%2===0)?[CYAN,MAG,1]:[MAG,CYAN,1];
    case 'break': return [VIO,BLUE,0.4];
    case 'idle': return [CYAN,MAG,0.28];
    default: return [CYAN,MAG,0.55];
  }
}
function beamGoal(i,c,out){
  const hx=heads[i].pos.x, b=c.beat, t=c.t;
  switch(c.kind){
    case 'build': { const p=c.prog, a=t*0.6+i*0.785, r=(1-p)*4+0.6;
      out.set(hx*0.5+(Math.cos(a)*r-hx*0.5)*p, 0, 2+(Math.sin(a)*r*0.6+0.5-2)*p); break; }
    case 'drop': case 'drop2': {
      const fam=Math.floor(c.barIn/4)%3, bi=Math.floor(b), e=1-Math.pow(1-Math.min(1,(b-bi)*3),3);
      const pat=(n,o)=>{ if(fam===0) return (n%2===0)?o.set(hx*1.5,0,6.5):o.set(-hx*0.8,0,1.5);
        if(fam===1){ const a=n*Math.PI/2+i*Math.PI/4; return o.set(Math.cos(a)*4.5,0,Math.sin(a)*3+1); }
        return o.set(hx*0.9,0,2.5+3.5*Math.sin(n*0.9+i*0.7)); };
      pat(bi-1,tA); pat(bi,tB); out.copy(tA).lerp(tB,e); break; }
    case 'break': { const a=t*0.25+i*0.8; out.set(hx*0.7+Math.sin(a)*3,0,1+Math.cos(a*1.3)*3); break; }
    default: { const a=t*0.4+i; out.set(hx*0.6+2.5*Math.sin(a),0,1+2*Math.cos(t*0.3+i*0.7)); }
  }
}
function lights(c,dt){
  const [c1,c2,I]=scheme(c), drop=c.kind==='drop'||c.kind==='drop2';
  const pulse=drop?0.6+0.4*c.down:1, black=c.lastBeat?0:1;
  const kAim=1-Math.exp(-dt*(drop?14:3));
  heads.forEach((h,i)=>{
    beamGoal(i,c,h.goal); h.aim.lerp(h.goal,kAim);
    _dir.subVectors(h.aim,h.pos); const len=_dir.length(); _dir.divideScalar(len);
    const r=len*0.085;
    h.beam.quaternion.setFromUnitVectors(_negY,_dir); h.beam.scale.set(r,len,r);
    const col=(i%2)?c2:c1, inten=I*pulse*black*(reduce?0.7:1);
    h.mat.uniforms.col.value.copy(col); h.mat.uniforms.inten.value=inten;
    h.lamp.material.color.copy(col).multiplyScalar(0.3+inten);
    spotP[i].set(h.aim.x,h.aim.z,r*1.15); spotC[i].set(col.r*inten,col.g*inten,col.b*inten);
  });
  washL.color.copy(c1); washR.color.copy(c2);
  washL.intensity=0.35+0.35*I*(drop?0.5+0.5*c.down:1)*black; washR.intensity=washL.intensity;
  key.intensity=0.45+0.15*c.down; backL.color.copy(c.kind==='break'?BLUE:VIO);
  // lasers
  const showL=drop||(c.kind==='build'&&c.barIn===c.bars-1&&!c.lastBeat);
  const fam=Math.floor(c.barIn/4)%2, b=c.beat;
  emitters.forEach(em=>{
    em.mat.opacity=showL?(reduce?0.45:0.75*(0.55+0.45*c.down)):0;
    em.beams.forEach((m,k)=>{ m.visible=showL;
      if(!showL) return;
      if(fam===0){ const spread=0.1+0.06*Math.sin(b*Math.PI/4);
        m.rotation.y=em.dir*(0.28+0.18*Math.sin(b*Math.PI/8))+(k-3)*spread;
        m.rotation.x=-(0.12+0.1*(0.5+0.5*Math.sin(b*Math.PI/2+k*0.4))); }
      else { m.rotation.y=Math.sin(b*Math.PI/4)*0.6+em.dir*0.2+(k-3)*0.05; m.rotation.x=-(0.08+0.18*(0.5+0.5*Math.sin(b*Math.PI/2))); }
    }); });
  neonU.value.copy(CYAN).lerp(MAG,0.5+0.5*Math.sin(Math.PI*c.beat)); neonInk.color.copy(neonU.value);
  holoU.beat.value=c.down;
}

/* ================= CAMERA + INPUT ================= */
const cam={yaw:0.1,pitch:0.2,dist:16,ty:2.6}, goal=Object.assign({},cam);
let autoCam=true, userUntil=0;
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
function shot(c){
  switch(c.kind){
    case 'intro': return {yaw:-0.5+c.prog*1.0, pitch:0.16, dist:15, ty:2.6};
    case 'build': return {yaw:0.15*Math.sin(c.t*0.2), pitch:0.08+0.18*c.prog, dist:15-6*c.prog, ty:2.4};
    case 'drop': case 'drop2': { const k=Math.floor(c.barIn/2)%4;
      if(k===0) return {yaw:0,pitch:0.22,dist:17,ty:3};
      if(k===1) return {yaw:0.55,pitch:0.03,dist:9.5,ty:2.2};
      if(k===2) return {yaw:-0.7,pitch:0.55,dist:18,ty:2.6};
      return {yaw:c.beat*0.12,pitch:0.18,dist:13,ty:2.6}; }
    case 'break': return {yaw:0.6*Math.sin(c.beat*Math.PI/32),pitch:0.32,dist:19,ty:3.2};
    case 'outro': return {yaw:-0.2+0.1*Math.sin(c.t*0.2),pitch:0.2,dist:15,ty:2.6};
    default: return {yaw:0.25*Math.sin(c.t*0.1),pitch:0.2,dist:16,ty:2.6};
  }
}
const pointers=new Map(); let pinch0=0, t=0;
stage.addEventListener('pointerdown',e=>{ try{ stage.setPointerCapture(e.pointerId); }catch(_){}
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY}); stage.classList.add('drag'); userUntil=t+6;
  if(pointers.size===2){ const [a,b]=[...pointers.values()]; pinch0=Math.hypot(a.x-b.x,a.y-b.y); } });
stage.addEventListener('pointermove',e=>{ const p=pointers.get(e.pointerId); if(!p) return;
  if(pointers.size===1){ goal.yaw-=(e.clientX-p.x)*0.008; goal.pitch=clamp(goal.pitch+(e.clientY-p.y)*0.006,-0.02,1.1); }
  p.x=e.clientX; p.y=e.clientY; userUntil=t+6;
  if(pointers.size===2){ const [a,b]=[...pointers.values()]; const d=Math.hypot(a.x-b.x,a.y-b.y); if(pinch0>0) goal.dist=clamp(goal.dist*pinch0/d,6,28); pinch0=d; } });
const endP=e=>{ pointers.delete(e.pointerId); if(!pointers.size) stage.classList.remove('drag'); pinch0=0; };
stage.addEventListener('pointerup',endP); stage.addEventListener('pointercancel',endP);
stage.addEventListener('wheel',e=>{ e.preventDefault(); goal.dist=clamp(goal.dist*(1+Math.sign(e.deltaY)*0.08),6,28); userUntil=t+6; },{passive:false});
let aspect=1;
function resize(){ const w=stage.clientWidth,h=stage.clientHeight; if(!w||!h) return;
  renderer.setSize(w,h,false); aspect=w/h; camera.aspect=aspect; camera.updateProjectionMatrix(); }
new ResizeObserver(resize).observe(stage); resize();

/* ================= UI ================= */
const $=id=>document.getElementById(id);
const startEl=$('start'), playBtn=$('playBtn'), synthBtn=$('synthBtn'), fileLbl=$('fileLbl'), credit=$('credit');
const hSec=$('hSec'), hMeta=$('hMeta'), beatEls=[...document.querySelectorAll('.beats span')], strobeEl=$('strobe');
let strobeOn=!reduce, crewN=(stage.clientWidth<700)?3:5;
$('strobeBtn').setAttribute('aria-pressed',String(strobeOn));
function setPlaying(p){ playing=p; playBtn.textContent=p?'Pause':'Play'; playBtn.setAttribute('aria-pressed',String(p)); }
function setCrew(n){ crewN=n; crew.forEach((e,i)=>{ e.ent.visible=i<n; }); document.querySelectorAll('[data-crew]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.crew===n))); }
setCrew(crewN);
async function startShow(){
  initAudio(); try{ await AC.resume(); }catch(_){}
  if(audioEl) audioEl.pause();
  startSynth(); started=true; setPlaying(true); startEl.hidden=true;
  synthBtn.setAttribute('aria-pressed','true'); fileLbl.removeAttribute('aria-pressed');
  credit.innerHTML='<b>Portal Pulse</b>: original track generated in real time with the Web Audio API, CC0. Load an audio file you have the rights to (for example a CC-licensed track) and the crew dances to its detected beat.';
}
$('goBtn').onclick=startShow;
synthBtn.onclick=startShow;
playBtn.onclick=async()=>{
  if(!started){ startShow(); return; }
  if(playing){ setPlaying(false); if(audioEl&&mode==='track') audioEl.pause(); try{ await AC.suspend(); }catch(_){} }
  else { try{ await AC.resume(); }catch(_){} if(audioEl&&mode==='track') audioEl.play().catch(()=>{}); setPlaying(true); }
};
$('fTrack').onchange=async e=>{
  const f=e.target.files&&e.target.files[0]; if(!f) return;
  initAudio(); try{ await AC.resume(); }catch(_){}
  if(audioEl){ audioEl.pause(); try{ mediaSrc.disconnect(); }catch(_){} try{ URL.revokeObjectURL(audioEl.src); }catch(_){} }
  audioEl=new Audio(); audioEl.src=URL.createObjectURL(f); audioEl.loop=true;
  mediaSrc=AC.createMediaElementSource(audioEl); mediaSrc.connect(master);
  synthOn=false; mode='track'; started=true; trackName=f.name.replace(/\.[^.]+$/,'').slice(0,40);
  Object.assign(TB,{b:0,len:SPB,lastOn:-9,iois:[],fluxAvg:0,prev:0,energy:0,peak:0.0001,kind:'intro',pend:'intro',pendT:0});
  try{ await audioEl.play(); setPlaying(true); startEl.hidden=true;
    synthBtn.setAttribute('aria-pressed','false');
    credit.textContent='Now playing your file "'+trackName+'". Tempo and energy are detected from the audio, so moves follow its kick drum and loudness. Choose Portal Pulse to return to the built-in track.';
  } catch(err){ credit.textContent='That file could not be played in this browser. Try an MP3, M4A or WAV file.'; mode='synth'; }
  e.target.value='';
};
$('vol').oninput=e=>{ if(master) master.gain.value=+e.target.value; };
document.querySelectorAll('[data-crew]').forEach(b=>b.onclick=()=>setCrew(+b.dataset.crew));
$('camBtn').onclick=e=>{ autoCam=!autoCam; e.currentTarget.setAttribute('aria-pressed',String(autoCam)); };
$('strobeBtn').onclick=e=>{ strobeOn=!strobeOn; e.currentTarget.setAttribute('aria-pressed',String(strobeOn)); };
document.addEventListener('visibilitychange',()=>{ if(!AC||!playing) return;
  if(document.hidden){ AC.suspend(); if(audioEl&&mode==='track') audioEl.pause(); }
  else { AC.resume(); if(audioEl&&mode==='track') audioEl.play().catch(()=>{}); } });
const SEC_COL={idle:'var(--muted)',intro:'var(--cyan)',build:'var(--violet)',drop:'var(--mag)',drop2:'var(--mag)',break:'var(--violet)',outro:'var(--cyan)'};
let lastName='', lastMeta='', lastKind='', lastBib=-1;

/* ================= LOOP ================= */
const clk=new THREE.Clock(), tmpW=new V3(), lv=new V3();
let kickAge=9, lastBeatInt=-1;
function frame(){
  const dt=Math.min(clk.getDelta(),0.05); t+=dt;
  analyse(dt,t);
  const c=clock(dt,t);
  // shockwave on each heard kick
  const bi=Math.floor(c.beat); if(c.kicking&&bi!==lastBeatInt){ kickAge=0; } lastBeatInt=bi; kickAge+=dt;
  // dancers
  crew.forEach(e=>{
    if(!e.ent.visible) return;
    choreo(e.T,c,e.i); if(e.i===0) randomBlink(e.T,c,dt); if(e.mirror) mirrorT(e.T);
    const P=e.P, T=e.T;
    for(const k in T){ if(k==='spin'){ P.spin=T.spin; continue; } P[k]+=(T[k]-P[k])*(1-Math.exp(-dt*(RATE[k]||5))); }
    e.hover.position.y=P.hover; e.torso.rotation.set(P.pitch,P.yaw+P.spin,P.roll,'YXZ');
    e.ent.updateMatrixWorld(true);
    e.arms.forEach(a=>applyArm(e,a));
  });
  const HP=hero.P;
  drawFace(t,HP); drawMini(HP);
  lights(c,dt);
  // ground
  const g=groundMat.uniforms; g.t.value=t*(reduce?0.3:1); g.speed.value=HP.ring; g.glow.value=HP.glow;
  g.kickAge.value=kickAge; g.kickAmp.value=(c.kind==='drop'||c.kind==='drop2'||c.kind==='intro'||c.kind==='outro')?1:0.4;
  hero.arms[0].podBody.localToWorld(tmpW.copy(hero.arms[0].ballOff)); g.h1.value.set(tmpW.x,tmpW.z);
  hero.arms[1].podBody.localToWorld(tmpW.copy(hero.arms[1].ballOff)); g.h2.value.set(tmpW.x,tmpW.z);
  // backdrop eyes follow the lead's face values
  const maxV=(c.kind==='drop'||c.kind==='drop2')?4.0+1.4*bassLv:c.kind==='build'?1.5+2.6*c.prog:c.kind==='break'?4.6:3.2;
  const glide=clamp(HP.eyeX/0.11,-1,1), pulse=clamp(0.25+0.75*c.down+level*0.5,0,1);
  portalLo.set(maxV*clamp(1-HP.recedeL,0,1.12),glide,pulse);
  portalHi.set(maxV*clamp(1-HP.recedeR,0,1.12),glide,pulse);
  portalLo.ownM.color.copy(colA); portalLo.otherM.color.copy(colB); portalHi.ownM.color.copy(colB); portalHi.otherM.color.copy(colA);
  // spectrum ring
  for(let j=0;j<SPEC_N;j++){ const band=j<BANDS?j:SPEC_N-1-j; const v=bandV[band];
    specVals[j]+=(v-specVals[j])*0.5;
    const a=j/SPEC_N*Math.PI*2;
    _o3.position.set(SPEC_C.x+Math.sin(a)*SPEC_R,SPEC_C.y+Math.cos(a)*SPEC_R,SPEC_C.z); _o3.rotation.set(0,0,-a);
    _o3.scale.set(1,0.15+2.8*specVals[j],1); _o3.updateMatrix(); specMesh.setMatrixAt(j,_o3.matrix); }
  specMesh.instanceMatrix.needsUpdate=true;
  // dust
  const dp=dustGeo.attributes.position.array, rise=0.25+highs*1.2;
  for(let i=0;i<DN;i++){ dp[i*3+1]+=dSp[i]*dt*rise; if(dp[i*3+1]>14) dp[i*3+1]=0; }
  dustGeo.attributes.position.needsUpdate=true; dustMat.size=0.06+0.06*highs;
  holoU.t.value=t;
  // camera
  const userActive=t<userUntil;
  if(autoCam&&!userActive){ const s=shot(c); goal.yaw=cam.yaw+wrap(s.yaw-cam.yaw); goal.pitch=s.pitch; goal.dist=s.dist*(aspect<0.8?1.45:1); goal.ty=s.ty; }
  const k=1-Math.exp(-dt*(autoCam&&!userActive?2.2:8));
  cam.yaw+=(goal.yaw-cam.yaw)*k; cam.pitch+=(goal.pitch-cam.pitch)*k; cam.dist+=(goal.dist-cam.dist)*k; cam.ty+=(goal.ty-cam.ty)*k;
  const cp=Math.cos(cam.pitch), shake=(c.kind==='drop'||c.kind==='drop2')&&!reduce?-0.04*c.down:0;
  camera.position.set(Math.sin(cam.yaw)*cp*cam.dist, cam.ty+Math.sin(cam.pitch)*cam.dist+shake, Math.cos(cam.yaw)*cp*cam.dist-1.2);
  camera.lookAt(0,cam.ty,-1.2); g.camXZ.value.set(camera.position.x,camera.position.z);
  // labels
  const w=stage.clientWidth, h=stage.clientHeight;
  crew.forEach(e=>{ const el=e.label; if(!e.ent.visible){ el.hidden=true; return; }
    lv.set(e.ent.position.x,0.15,e.ent.position.z+1.35*e.opt.s).project(camera);
    if(lv.z>1){ el.hidden=true; return; } el.hidden=false;
    el.style.transform='translate('+((lv.x*0.5+0.5)*w).toFixed(1)+'px,'+((-lv.y*0.5+0.5)*h).toFixed(1)+'px) translate(-50%,0)'; });
  // strobe + HUD
  strobeEl.style.opacity=strobeOn?(0.5*c.flash).toFixed(3):'0';
  if(c.name!==lastName){ hSec.textContent=c.name; lastName=c.name; }
  if(c.kind!==lastKind){ hSec.style.color=SEC_COL[c.kind]||'var(--fg)'; lastKind=c.kind; }
  if(c.meta!==lastMeta){ hMeta.textContent=c.meta; lastMeta=c.meta; }
  if(c.bib!==lastBib){ beatEls.forEach((s,i)=>s.classList.toggle('on',i===c.bib&&c.kind!=='idle')); lastBib=c.bib; }
  renderer.render(scene,camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.RaBbLE={crew,hero,setCrew,start:startShow};
})();
}
