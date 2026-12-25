"""Headless OpenGL ES 3 validation of the actual browser GLSL, using Mesa EGL.
Linux test only; not required for app playback. Requires numpy/Pillow/scipy + libEGL/libGLESv2.
"""
import ctypes as C, json, os, subprocess, time
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation
R=Path(__file__).resolve().parents[1]
os.environ.setdefault('EGL_PLATFORM','surfaceless')
E=C.CDLL('libEGL.so.1');G=C.CDLL('libGLESv2.so.2');I=C.c_int;U=C.c_uint;F=C.c_float;P=C.c_void_p
def api(lib,n,r,*a):
 f=getattr(lib,n);f.restype=r;f.argtypes=a;return f
def egl(n,r,*a):return api(E,n,r,*a)
def gl(n,r,*a):return api(G,n,r,*a)
display=egl('eglGetDisplay',P,P)(None);major=I();minor=I();assert egl('eglInitialize',U,P,P,P)(display,C.byref(major),C.byref(minor))
assert egl('eglBindAPI',U,U)(0x30A0)
def arr(*x):return (I*len(x))(*x)
config=P();count=I();assert egl('eglChooseConfig',U,P,P,P,I,P)(display,arr(0x3033,1,0x3040,0x40,0x3024,8,0x3023,8,0x3022,8,0x3038),C.byref(config),1,C.byref(count)) and count.value
surf=egl('eglCreatePbufferSurface',P,P,P,P)(display,config,arr(0x3057,1920,0x3056,1080,0x3038));ctx=egl('eglCreateContext',P,P,P,P,P)(display,config,None,arr(0x3098,3,0x3038));assert egl('eglMakeCurrent',U,P,P,P,P)(display,surf,surf,ctx)
print('Renderer:',gl('glGetString',C.c_char_p,U)(0x1F01).decode())
sh=json.loads(subprocess.check_output(['node','-e',"console.log(JSON.stringify(require('./src/shaders.js')))"],cwd=R))
def shader(kind,src):
 k=gl('glCreateShader',U,U)(kind);s=C.c_char_p(src.encode());gl('glShaderSource',None,U,I,P,P)(k,1,C.byref(s),None);gl('glCompileShader',None,U)(k);ok=I();gl('glGetShaderiv',None,U,U,P)(k,0x8B81,C.byref(ok));b=C.create_string_buffer(8192);gl('glGetShaderInfoLog',None,U,I,P,P)(k,len(b),None,b);assert ok.value,b.value.decode();return k
programs={}
for name in ['copy','extract','blur','restore','compose']:
 p=gl('glCreateProgram',U)();gl('glAttachShader',None,U,U)(p,shader(0x8B31,sh['vs']));gl('glAttachShader',None,U,U)(p,shader(0x8B30,sh[name]));gl('glLinkProgram',None,U)(p);ok=I();gl('glGetProgramiv',None,U,U,P)(p,0x8B82,C.byref(ok));b=C.create_string_buffer(8192);gl('glGetProgramInfoLog',None,U,I,P,P)(p,len(b),None,b);assert ok.value,b.value.decode();programs[name]=p
print('All 5 shader programs compiled and linked')
def texture(w,h,pixels=None,high_precision=False):
 t=U();gl('glGenTextures',None,I,P)(1,C.byref(t));gl('glBindTexture',None,U,U)(0xDE1,t)
 for k,v in [(0x2801,0x2601),(0x2800,0x2601),(0x2802,0x812F),(0x2803,0x812F)]:gl('glTexParameteri',None,U,U,I)(0xDE1,k,v)
 gl('glTexImage2D',None,U,I,I,I,I,I,U,U,P)(0xDE1,0,0x881A if high_precision else 0x8058,w,h,0,0x1908,0x140B if high_precision else 0x1401,pixels.ctypes.data if pixels is not None else None);return t.value
def target(w,h,high_precision=False):
 t=texture(w,h,high_precision=high_precision);f=U();gl('glGenFramebuffers',None,I,P)(1,C.byref(f));gl('glBindFramebuffer',None,U,U)(0x8D40,f);gl('glFramebufferTexture2D',None,U,U,U,U,I)(0x8D40,0x8CE0,0xDE1,t,0);assert gl('glCheckFramebufferStatus',U,U)(0x8D40)==0x8CD5;return(t,f.value,w,h)
def draw(name,dst,tex,uniform={}):
 t,f,w,h=dst;p=programs[name];gl('glBindFramebuffer',None,U,U)(0x8D40,f);gl('glViewport',None,I,I,I,I)(0,0,w,h);gl('glUseProgram',None,U)(p)
 loc=lambda k:gl('glGetUniformLocation',I,U,C.c_char_p)(p,k.encode())
 for i,(k,t) in enumerate(tex.items()):gl('glActiveTexture',None,U)(0x84C0+i);gl('glBindTexture',None,U,U)(0xDE1,t);gl('glUniform1i',None,I,I)(loc(k),i)
 for k,x in uniform.items():
  if isinstance(x,bool) or k=='mode':gl('glUniform1i',None,I,I)(loc(k),int(x))
  elif isinstance(x,tuple):gl('glUniform'+str(len(x))+'f',None,I,*([F]*len(x)))(loc(k),*x)
  else:gl('glUniform1f',None,I,F)(loc(k),x)
 gl('glDrawArrays',None,U,I,I)(4,0,3)
def read(dst):
 _,f,w,h=dst;gl('glBindFramebuffer',None,U,U)(0x8D40,f);a=np.empty((h,w,4),np.uint8);gl('glReadPixels',None,I,I,I,I,U,U,P)(0,0,w,h,0x1908,0x1401,a.ctypes.data);return a
def run(img,profile='capture',strength=.75,roi=(0.,0.,1.,1.),manual_veil=0.,field_veil=0.,field_falloff=0.,overrides=None,cal=None,cal_scale=1.,detail_guard=0.,float_targets=False):
 a=np.ascontiguousarray(np.asarray(img.convert('RGBA'))[::-1]);h,w=a.shape[:2];src=texture(w,h,a);bw,bh=(w+6)//7,(h+6)//7
 A,B,D,W=[target(bw,bh,float_targets) for _ in range(4)];out=target(w,h,float_targets);small=target(160,round(160*h/w));draw('copy',small,{'src':src});data=read(small);p=json.loads(subprocess.check_output(['node','-e',"const C=require('./src/core.js');const a=require('fs').readFileSync(0);const s=C.stats(a,+process.argv[1],+process.argv[2]);console.log(JSON.stringify(C.target(s,process.argv[3])))",str(small[2]),str(small[3]),profile],input=data.tobytes(),cwd=R))
 if overrides:p.update(overrides)
 draw('extract',A,{'src':src});draw('blur',B,{'src':A[0]},{'delta':(1/bw,0)});draw('blur',D,{'src':B[0]},{'delta':(0,1/bh)});draw('blur',B,{'src':D[0]},{'delta':(2.5/bw,0)});draw('blur',W,{'src':B[0]},{'delta':(0,2.5/bh)})
 u={'floorLevel':p['floor'],'haloAmount':p['halo'],'detailAmount':p['detail'],'denoiseAmount':0,'strength':strength,'roi':roi,'pixel':(1/w,1/h),'wide':True,'projectorGamma':1,'projectorLift':0,'manualVeil':manual_veil,'hazeAmount':p.get('haze',0),'ambientFloor':p.get('ambient',0),'fieldRect':roi,'fieldVeil':field_veil,'fieldFalloff':field_falloff,'calA':tuple(cal['coeff'][:4]) if cal else (0,0,0,0),'calB':(cal['coeff'][4],cal['coeff'][5],cal_scale,0) if cal else (0,0,0,0),'calRect':tuple(cal['roi']) if cal else (0,0,1,1),'detailGuard':detail_guard}
 draw('restore',out,{'src':src,'haloTex':D[0],'wideTex':W[0]},u);result=None
 if not float_targets:result=read(out)[::-1].copy()
 else:
  final=target(w,h);draw('compose',final,{'src':src,'other':out[0]},{'mode':1,'split':.5,'imageAspect':w/h,'viewAspect':w/h,'hqScale':True,'outputSize':(w,h)});result=read(final)[::-1].copy()
 comp=target(w,h);draw('compose',comp,{'src':src,'other':out[0]},{'mode':0,'split':.5,'imageAspect':w/h,'viewAspect':w/h});assert np.array_equal(read(comp),a),'Original compositor mismatch'
 return result[:,:,:3],p
clean=np.asarray(Image.open(R/'tests/fixtures/clean.png'));degraded=np.asarray(Image.open(R/'tests/fixtures/degraded.png'));restored,p=run(Image.fromarray(degraded));core=(clean.max(axis=2)>120);halo=binary_dilation(core,iterations=35)&~core;far=~binary_dilation(core,iterations=55)
mae=lambda x,m:float(np.abs(x.astype(float)-clean)[m].mean())
print('Parameters:',p)
report={k:{'degraded_mae':mae(degraded,m),'restored_mae':mae(restored,m)} for k,m in [('halo',halo),('core',core),('far',far)]}
print(json.dumps(report,indent=2))
assert report['halo']['restored_mae']<report['halo']['degraded_mae']*.95,'Halo gate failed'
assert report['core']['restored_mae']<=report['core']['degraded_mae']+5,'Core gate failed'
# ROI outside must stay unchanged except for feather area.
roi_result,_=run(Image.fromarray(degraded),roi=(.35,.25,.65,.65));assert np.max(np.abs(roi_result[:40].astype(int)-degraded[:40].astype(int)))<=1
Image.fromarray(restored).save(R/'tests/fixtures/restored.png')
(R/'tests/fixtures/results.json').write_text(json.dumps(report,indent=2))
print('PASS: halo improvement, core retention, original pixel identity, ROI isolation')

# New v0.2 validation: known additive centre hotspot and multiplicative edge falloff.
from fixture import encode,linear
yy,xx=np.mgrid[0:360,0:640]
rr=(((xx+.5)/640*2-1)**2+((yy+.5)/360*2-1)**2)/2
results={}
for name,base in [('dark',.045),('bright',.58)]:
 ref=np.full((360,640,3),base)
 degraded_f=encode(ref*(1-.28*rr[:,:,None])+.035*(1-rr[:,:,None]))
 ref8=encode(ref)
 corrected,_=run(Image.fromarray(degraded_f),profile='original',strength=1,field_veil=.035,field_falloff=.28)
 # Independent spatial pass: disable auto tone/halo to isolate the calibrated inverse.
 before=float(np.abs(degraded_f.astype(float)-ref8).mean());after=float(np.abs(corrected.astype(float)-ref8).mean())
 print('Spatial',name,'MAE',round(before,3),'->',round(after,3))
 assert after<before*.35
 results[name]={'before':before,'after':after}
# Bright haze fixture: original scene with broad reduced contrast and raised blacks.
ref=np.tile(np.linspace(.035,.78,640)[None,:,None],(360,1,3))
degraded_f=encode(ref*.72+.095);ref8=encode(ref)
corrected,p=run(Image.fromarray(degraded_f))
before=float(np.abs(degraded_f.astype(float)-ref8).mean());after=float(np.abs(corrected.astype(float)-ref8).mean())
print('Diffuse haze MAE',round(before,3),'->',round(after,3),'amount',p['haze'])
results['diffuse_haze']={'before':before,'after':after}
assert after<before, 'Diffuse haze fixture did not improve'
# No artificial dark ring on clean mid-grey with bright lettering/blocks.
from PIL import ImageDraw
clean_im=Image.new('RGB',(640,360),(88,88,88));dr=ImageDraw.Draw(clean_im);dr.rectangle((220,135,420,155),fill=(250,250,250));clean_a=np.asarray(clean_im)
corrected,_=run(clean_im)
bright_mask=clean_a.max(axis=2)>200
ring=binary_dilation(bright_mask,iterations=18)&~bright_mask
far=~binary_dilation(bright_mask,iterations=70)
ring_excess=float(corrected[far].mean()-corrected[ring].mean())
print('Clean background reverse halo depth:',round(ring_excess,3))
results['reverse_halo_depth']=ring_excess
assert ring_excess<18
(R/'tests/fixtures/v02-results.json').write_text(json.dumps(results,indent=2))
print('PASS: two-way field correction, haze and clean-edge protection')
# v0.3 learned black-field: a calibrated asymmetric spatial profile, a separate
# test scene with known brightness, and reference text preservation.
coeff=[.078,.005,-.009,-.039,.002,-.022]
u=(xx+.5)/640*2-1;v=(yy+.5)/360*2-1
field=np.clip(coeff[0]+coeff[1]*u+coeff[2]*v+coeff[3]*u*u+coeff[4]*u*v+coeff[5]*v*v,0,.30)
reference=np.zeros((360,640,3));reference[135:155,220:420]=.77;reference[166:176,245:395]=.77
obs=encode(np.clip(reference+field[:,:,None],0,1))
raw=np.asarray(Image.fromarray(obs).resize((160,90)).convert('RGBA'))[::-1].copy()
cal=json.loads(subprocess.check_output(['node','-e',"const C=require('./src/core.js');let b=require('fs').readFileSync(0);let p=C.fitBlackProfile(C.stats(b,160,90));console.log(JSON.stringify(p))"],input=raw.tobytes(),cwd=R))
assert cal is not None
corr,_=run(Image.fromarray(obs),profile='original',strength=1,cal=cal,cal_scale=1)
ref8=encode(reference);background=reference[:,:,0]<.1
baseline=float(np.abs(obs.astype(float)-ref8)[background].mean());after=float(np.abs(corr.astype(float)-ref8)[background].mean())
text_error=float(np.abs(corr.astype(float)-ref8)[~background].mean())
assert after<baseline*.5 and text_error<12
# Test same map on an unseen, different reference scene with the same simulated capture offset.
known=np.tile(np.linspace(.03,.65,640)[None,:,None],(360,1,3));obs2=encode(np.clip(known+field[:,:,None],0,1));ref2=encode(known)
corr2,_=run(Image.fromarray(obs2),profile='original',strength=1,cal=cal,cal_scale=1)
base2=float(np.abs(obs2.astype(float)-ref2).mean());after2=float(np.abs(corr2.astype(float)-ref2).mean())
assert after2<base2*.6
result={'black_background_mae_before':baseline,'black_background_mae_after':after,'text_core_mae':text_error,'unseen_scene_mae_before':base2,'unseen_scene_mae_after':after2}
print('Learned calibration:',json.dumps(result,indent=2))
(R/'tests/fixtures/v03-results.json').write_text(json.dumps(result,indent=2))

# v0.4: production shader guard on a real shadow-texture pattern.
pattern=np.full((180,320,3), .09)
pattern[40:140,60:260,:]=np.where(np.arange(200)[None,:,None]%2==0,.021,.048)
obs=encode(pattern)
opts={'floor':.045,'haze':.22,'halo':0.,'detail':0.}
plain,_=run(Image.fromarray(obs),strength=1,overrides=opts,detail_guard=0.)
guard,_=run(Image.fromarray(obs),strength=1,overrides=opts,detail_guard=1.)
contrast=lambda a:float(np.abs(np.diff(a[50:130,70:250].astype(float),axis=1)).mean())
# Guard should retain the low-level texture more accurately.
base=contrast(obs);unprotected=contrast(plain);protected=contrast(guard)
print('Shadow microcontrast:',base,unprotected,protected)
assert abs(protected-base)<abs(unprotected-base), 'Detail guard did not improve microcontrast'
actual,_=run(Image.fromarray(degraded),detail_guard=1.)
actual_halo=mae(actual,halo);actual_core=mae(actual,core)
print('Production guard halo/core MAE:',actual_halo,actual_core)
assert actual_halo<mae(degraded,halo) and actual_core<=mae(degraded,core)+5
# Bounded GPU scaling: use a high-contrast step and require no overshoot.
small=np.full((16,32,4),255,np.uint8);small[:,:16,:3]=40;small[:,16:,:3]=210
tex=texture(32,16,small);large=target(128,64)
draw('compose',large,{'src':tex,'other':tex},{'mode':1,'split':.5,'imageAspect':2.,'viewAspect':2.,'hqScale':True,'outputSize':(128,64)})
out=read(large)[:,:,:3];assert out.min()==40 and out.max()==210
assert np.any((out>40)&(out<210))
result={'shadow_contrast_input':base,'shadow_contrast_without_guard':unprotected,'shadow_contrast_with_guard':protected,'actual_halo_mae_before':mae(degraded,halo),'actual_halo_mae_after':actual_halo,'actual_core_mae_before':mae(degraded,core),'actual_core_mae_after':actual_core,'bounded_cubic_scaling':True}
(R/'tests/fixtures/v04-results.json').write_text(json.dumps(result,indent=2))
print('PASS: production fidelity guard and bounded GPU scaling')

# v0.4.1: the production float render target, physical-size output and anti-aliasing path.
float_corrected,_=run(Image.fromarray(degraded),detail_guard=1.,float_targets=True)
float_halo=mae(float_corrected,halo);float_core=mae(float_corrected,core)
assert float_halo<mae(degraded,halo) and float_core<=mae(degraded,core)+5
print('Float correction halo/core MAE:',float_halo,float_core)
# Same-size HQ sampling is a byte-for-byte bypass, even in complete colour/noise ramp.
rng=np.random.default_rng(426);pattern=rng.integers(0,256,(51,79,4),dtype=np.uint8);pattern[:,:,3]=255
tex=texture(79,51,pattern);same=target(79,51)
draw('compose',same,{'src':tex,'other':tex},{'mode':1,'split':.5,'imageAspect':79/51,'viewAspect':79/51,'hqScale':True,'outputSize':(79,51)})
same_match=np.array_equal(read(same),pattern);assert same_match
# A deliberately awkward scale ratio: exact area integration must resist aliasing.
checker=(np.indices((72,120)).sum(axis=0)%2*255).astype(np.uint8)
pattern=np.empty((72,120,4),np.uint8);pattern[:,:,:3]=checker[:,:,None];pattern[:,:,3]=255
tex=texture(120,72,pattern);scaled=target(43,27)
settings={'mode':1,'split':.5,'imageAspect':120/72,'viewAspect':43/27,'outputSize':(43,27)}
draw('compose',scaled,{'src':tex,'other':tex},{**settings,'hqScale':False})
linear_error=float(np.abs(read(scaled)[:,:,:3].astype(float)-127.5).mean())
draw('compose',scaled,{'src':tex,'other':tex},{**settings,'hqScale':True})
area_error=float(np.abs(read(scaled)[:,:,:3].astype(float)-127.5).mean())
print('Downscale checkerboard alias error, linear vs area:',linear_error,area_error)
assert area_error < linear_error*.55
# Validate weak colour components at the very darkest code values do not get crushed.
ramp=np.zeros((16,256,3),np.uint8);ramp[:,:,2]=np.arange(256)
unchanged,_=run(Image.fromarray(ramp),profile='original',strength=1,float_targets=True)
dark_error=int(np.abs(unchanged.astype(int)-ramp.astype(int)).max())
assert dark_error<=1
result={'float_target':True,'float_halo_mae':float_halo,'float_core_mae':float_core,'exact_size_matches':same_match,'linear_alias_error':linear_error,'area_alias_error':area_error,'neutral_dark_ramp_max_code_error':dark_error}
(R/'tests/fixtures/v041-results.json').write_text(json.dumps(result,indent=2))
print('PASS: float intermediates, exact-size identity, downsampling anti-alias, dark-colour fidelity')
