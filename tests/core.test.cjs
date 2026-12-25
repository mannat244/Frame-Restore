const test=require('node:test'),assert=require('node:assert/strict'),C=require('../src/core.js');
function image(w,h,fn){const a=new Uint8Array(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let p=fn(x,y);if(!Array.isArray(p))p=[p,p,p];a.set([...p,255],(y*w+x)*4)}return a}
test('flat black and white bypass, finite percentiles',()=>{for(let n of [0,255,128]){const s=C.stats(image(32,32,()=>n),32,32);assert.equal(s.hist.reduce((a,b)=>a+b),1);assert.equal(C.target(s).floor,0);assert.equal(C.target(s).halo,0);assert(s.p99>=s.p05)}});
test('histogram ROI and empty input',()=>{const a=image(20,20,x=>x<10?0:255);assert(C.stats(a,20,20,[0,0,.5,1]).mean<.01);assert(C.stats(a,20,20,[.5,0,1,1]).mean>.99);assert.equal(C.stats(a,20,20,[.1,.1,.1,.1]),null);assert.equal(C.stats([],20,20),null)});
test('tone bounded monotonic',()=>{for(let f of [0,.01,.07]){let prev=0;for(let i=0;i<=1000;i++){const y=C.tone(i/1000,f);assert(y>=prev-1e-10&&y<=1);prev=y}}assert.equal(C.tone(.4,0),.4)});
test('EMA independent of sample cadence',()=>{const a=C.smooth(0,1,1,.5);const b=C.smooth(C.smooth(0,1,.5,.5),1,.5,.5);assert(Math.abs(a-b)<1e-9)});
test('capture adaptation and profile',()=>{const s=C.stats(image(80,60,(x,y)=>x>30&&x<50&&y>20&&y<40?250:x>20&&x<60&&y>10&&y<50?95:45),80,60);const p=C.target(s);assert(p.halo>0);assert(p.floor>0);assert(C.target(s,'cinema').halo<p.halo);assert.equal(C.target(s,'original').halo,0);assert.equal(C.target(s,'projector').floor,0)});
test('cut and seek reset',()=>{const ctl=new C.Controller(),dark=C.stats(image(20,20,()=>0),20,20),white=C.stats(image(20,20,()=>255),20,20);ctl.update(dark,0,'capture');assert.equal(ctl.update(white,.2,'capture').status,'Scene cut — reset');ctl.reset();assert.equal(ctl.t,null);assert.equal(ctl.params.floor,0)});
test('aspect ratio geometry',()=>{const r=C.fit(1920,1080,1000,1000);assert(Math.abs(r.width-1000)<1e-8);assert(Math.abs(r.height-562.5)<1e-8);assert(Math.abs(r.y-218.75)<1e-8)});
test('saturated red source is measured despite lower luminance',()=>{const s=C.stats(image(20,20,(x,y)=>x<3?[255,0,0]:10),20,20);assert(s.bright>.1);assert(s.clip>.1);assert(s.saturation>.1)});
const encode=x=>Math.round(255*(x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055));
test('symmetric encoded bars excluded, bright picture retained',()=>{
 const a=image(100,80,(x,y)=>y<8||y>=72?0:130);
 const s=C.stats(a,100,80);
 assert.deepEqual(s.roi,[0,.1,1,.9]);assert(s.mean>.21);
});
test('nonuniform illumination accumulates across distinct brightness levels',()=>{
 const f=new C.FieldEstimator(),w=140,h=100;let t=0;
 for(let round=0;round<4;round++)for(const base of [.035,.13,.25,.39,.55,.7]){
  const a=image(w,h,(x,y)=>{const q=(((x+.5)/w*2-1)**2+((y+.5)/h*2-1)**2)/2;return encode(base*(1-.28*q)+.035*(1-q))});
  const s=C.stats(a,w,h);f.update(s,t+=1);
 }
 assert(f.samples.length>=4);assert(f.confidence>.2);assert(f.veil>.006);assert(f.falloff>.06);assert(f.veil<.10);assert(f.falloff<.50);
 f.reset();assert.equal(f.veil,0);
});
test('one scene or an asymmetric lighting gradient does not learn a correction',()=>{
 const f=new C.FieldEstimator(),w=140,h=100;
 for(let i=0;i<20;i++){const s=C.stats(image(w,h,(x,y)=>encode(.15+.35*x/w)),w,h);f.update(s,i)}
 assert.equal(f.veil,0);assert.equal(f.falloff,0);
});
test('dehaze remains bounded and disabled in original / projector',()=>{
 const s=C.stats(image(80,60,(x,y)=>x<40?100:180),80,60);
 assert(C.target(s).haze>0);assert(C.target(s).haze<=.24);assert.equal(C.target(s,'projector').haze,0);assert.equal(C.target(s,'original').haze,0);
});
test('fit black-field from text card and reject ordinary bright frame',()=>{
 const w=160,h=66,coef=[.078,.005,-.009,-.039,.002,-.022];
 const a=image(w,h,(x,y)=>{const u=(x+.5)/w*2-1,v=(1-(y+.5)/h)*2-1;return encode((x>45&&x<115&&y>28&&y<38)?.72:C.predict(coef,u,v))});
 const s=C.stats(a,w,h),p=C.fitBlackProfile(s);
 assert(p&&C.isProfile(p));assert(p.coverage>.80);assert(p.rmse<.018);
 for(const u of [-.7,0,.7])for(const v of [-.7,0,.7])assert(Math.abs(C.predict(p.coeff,u,v)-C.predict(coef,u,v))<.022);
 assert.equal(C.fitBlackProfile(C.stats(image(w,h,()=>230),w,h)),null);
 assert(C.calibrationScale(s,p)>.7);
 assert(C.calibrationScale(C.stats(image(w,h,()=>0),w,h),p)<.02);
 const learner=new C.CalibrationLearner();assert.equal(learner.observe(s,0),null);assert.equal(learner.observe(s,.3),null);assert(learner.observe(s,.6));
});
test('import rejects malformed coefficient, ROI and version',()=>{
 const p=require('../src/sample-profile.json');assert(C.isProfile(p));
 assert(!C.isProfile({...p,coeff:[NaN,0,0,0,0,0]}));assert(!C.isProfile({...p,roi:[0,0,0,0]}));assert(!C.isProfile({...p,version:2}));
});
test('SRT/VTT subtitle timing, overlap, unsafe text stays inert',()=>{
 const cues=C.parseSubtitles('1\r\n00:00:01,500 --> 00:00:03,000\r\n<b>Hello</b>\r\n\r\n2\r\n00:00:02,000 --> 00:00:04,000\r\nWorld');
 assert.equal(C.cueAt(cues,1.4),'');assert.equal(C.cueAt(cues,2.5),'Hello\nWorld');assert.equal(C.cueAt(cues,3),'World');
 assert.equal(C.parseSubtitles('WEBVTT\n\n00:02.000 --> 00:03.000 align:start\nHi')[0].text,'Hi');
 assert.deepEqual(C.parseSubtitles('00:02.000 --> 00:01.000\nInvalid'),[]);
});
test('Movie length clock and sensible resume boundaries',()=>{
 assert.equal(C.formatClock(7261),'2:01:01');assert.equal(C.formatClock(NaN),'0:00');assert.equal(C.resumePoint(100,6000),100);assert.equal(C.resumePoint(2,6000),0);assert.equal(C.resumePoint(5990,6000),0);
});
test('All statically referenced player controls exist',()=>{
 const fs=require('node:fs'),path=require('node:path'),app=fs.readFileSync(path.join(__dirname,'../src/app.js'),'utf8'),html=fs.readFileSync(path.join(__dirname,'../src/index.html'),'utf8');
 for(const m of app.matchAll(/\$\('([^']+)'\)/g))assert(html.includes('id="'+m[1]+'"'),m[1]);
});
test('Physical backing resolution matches high-DPI and leaves native dimensions intact',()=>{
 assert.deepEqual(C.renderSize(1920,1080,1),{width:1920,height:1080,scale:1});
 assert.deepEqual(C.renderSize(1440,900,2.5),{width:3600,height:2250,scale:2.5});
 const r=C.renderSize(5000,3000,2,4096,4096);assert(r.width===4096&&r.height<=4096);
});
test('Control idle timer hides at 2.5s, restarts on genuine activity and stays visible paused',()=>{
 let t=0,enabled=true,last=null,serial=0,scheduled=new Map();
 function step(ms){t+=ms;for(const [id,task] of [...scheduled])if(task.at<=t){scheduled.delete(id);task.fn()}}
 const h=new C.AutoHide({enabled:()=>enabled,apply:x=>last=x,now:()=>t,setTimer:(fn,ms)=>{scheduled.set(++serial,{fn,at:t+ms});return serial},clearTimer:id=>scheduled.delete(id)});
 h.reveal();step(2499);assert.equal(last,false);step(1);assert.equal(last,true);
 h.reveal();assert.equal(last,false);step(2000);h.reveal();step(2000);assert.equal(last,false);step(500);assert.equal(last,true);
 enabled=false;h.reveal();step(10000);assert.equal(last,false);enabled=true;h.reveal();step(2500);assert.equal(last,true);
});
test('Fullscreen style cannot override hidden controls because of focus; app removes focus',()=>{
 const fs=require('node:fs'),path=require('node:path'),app=fs.readFileSync(path.join(__dirname,'../src/app.js'),'utf8'),css=fs.readFileSync(path.join(__dirname,'../src/style.css'),'utf8');
 assert(!css.includes('.controls:focus-within'));
 assert(css.replace(/\s/g,'').includes('autoHide.controls{opacity:0;visibility:hidden'));
 assert(app.includes('document.activeElement.blur()'));assert(app.replace(/\s/g,'').includes("$('controls').inert=hidden"));assert(app.replace(/\s/g,'').includes("layout.addEventListener('focusin',reveal)"));
});
test('Default browser timers have the required global receiver (Illegal invocation regression)',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
 const context=vm.createContext({});
 vm.runInContext(`
  let callbacks=new Map(), serial=0, clock=0, hidden=false;
  globalThis.performance={now:()=>clock};
  globalThis.setTimeout=function(fn,ms){'use strict';if(this!==globalThis)throw TypeError('Illegal invocation');callbacks.set(++serial,{fn,at:clock+ms});return serial};
  globalThis.clearTimeout=function(id){'use strict';if(this!==globalThis)throw TypeError('Illegal invocation');callbacks.delete(id)};
 `,context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/core.js'),'utf8'),context);
 const result=vm.runInContext(`
  const h=new FrameCore.AutoHide({enabled:()=>true,apply:x=>hidden=x});
  h.reveal();h.reveal();clock=2500;
  for(const [id,t] of [...callbacks]){if(t.at<=clock){callbacks.delete(id);t.fn()}}
  hidden
 `,context);
 assert.equal(result,true);
});
