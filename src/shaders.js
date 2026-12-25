(function(root){
const vs=`#version 300 es
out vec2 v;
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);v=p;}`;
// Oversized triangle: p ranges 0..2; interpolated v ranges 0..1.
const head=`#version 300 es
precision highp float; in vec2 v; out vec4 outColor;
uniform sampler2D src;
vec3 linearize(vec3 q){return mix(q/12.92,pow((q+.055)/1.055,vec3(2.4)),step(vec3(.04045),q));}
vec3 encode(vec3 q){q=clamp(q,0.,1.);return mix(q*12.92,1.055*pow(q,vec3(1./2.4))-.055,step(vec3(.0031308),q));}
float Y(vec3 q){return dot(q,vec3(.2126,.7152,.0722));}
float mx(vec3 q){return max(q.r,max(q.g,q.b));}
`;
const copy=head+`void main(){outColor=texture(src,v);}`;
const extract=head+`void main(){vec3 c=linearize(texture(src,v).rgb);float a=smoothstep(.16,.62,mx(c));outColor=vec4(c*a,1.);}`;
const blur=head+`uniform vec2 delta;
void main(){vec3 c=texture(src,v).rgb*.227027;
c+=(texture(src,v+delta*1.384615).rgb+texture(src,v-delta*1.384615).rgb)*.316216;
c+=(texture(src,v+delta*3.230769).rgb+texture(src,v-delta*3.230769).rgb)*.070270;
outColor=vec4(c,1.);}`;
// Confirm the previous CPU estimate against the current frame on the GPU.
// A one-pixel confidence target avoids a CPU readback on every video frame.
const validate=head+`uniform sampler2D backgroundTex;uniform vec4 fieldRect;
void main(){
 float miss=0.;
 for(int j=0;j<10;j++)for(int i=0;i<16;i++){
  vec2 q=(vec2(float(i),float(j))+.5)/vec2(16.,10.);
  vec2 uv=mix(fieldRect.xy,fieldRect.zw,q);
  vec3 raw=texture(src,vec2(uv.x,1.-uv.y)).rgb;
  float expected=texture(backgroundTex,vec2(q.x,1.-q.y)).r;
  miss+=smoothstep(.055,.11,abs(Y(raw)-expected));
 }
 outColor=vec4(1.-smoothstep(.14,.32,miss/160.),0.,0.,1.);
}`;
const restore=head+`uniform sampler2D matchTex; uniform sampler2D backgroundTex;uniform float cardAmount;
uniform sampler2D haloTex;uniform sampler2D wideTex;uniform float shadowGain,highlightCut,floorLevel,haloAmount,detailAmount,denoiseAmount,strength,projectorGamma,projectorLift,manualVeil,hazeAmount,ambientFloor,fieldVeil,fieldFalloff,detailGuard;uniform vec4 roi,fieldRect,calRect,calA,calB;uniform vec2 pixel;uniform bool wide;
float mask(vec2 t){float f=.018;vec2 q=vec2(t.x,1.-t.y);vec2 a=smoothstep(roi.xy-vec2(f),roi.xy+vec2(f),q);vec2 b=1.-smoothstep(roi.zw-vec2(f),roi.zw+vec2(f),q);if(roi.x==0.)a.x=1.;if(roi.y==0.)a.y=1.;if(roi.z==1.)b.x=1.;if(roi.w==1.)b.y=1.;return a.x*a.y*b.x*b.y;}
void main(){vec3 raw=texture(src,v).rgb;vec3 c=linearize(raw);float l=Y(c);
vec3 n0=linearize(texture(src,v+vec2(pixel.x,0.)).rgb);
vec3 n1=linearize(texture(src,v-vec2(pixel.x,0.)).rgb);
vec3 n2=linearize(texture(src,v+vec2(0.,pixel.y)).rgb);
vec3 n3=linearize(texture(src,v-vec2(0.,pixel.y)).rgb);
vec3 n=(n0+n1+n2+n3)*.25;
float lo=min(l,min(min(Y(n0),Y(n1)),min(Y(n2),Y(n3))));
float hi=max(l,max(max(Y(n0),Y(n1)),max(Y(n2),Y(n3))));
float localRange=hi-lo;
float edge=abs(l-Y(n));float protect=1.-smoothstep(.18,.63,mx(c));
vec3 spill=texture(haloTex,v).rgb;if(wide)spill=mix(spill,texture(wideTex,v).rgb,.36);
// Limit halo subtraction around edges and never create a trough below the estimated ambient dark level.
vec3 removal=min(spill*haloAmount*protect*(1.-.65*smoothstep(.025,.15,edge)),c*.55);
float budget=max(0.,l-max(l*.48,min(l,ambientFloor*.77)));
removal*=min(1.,budget/max(Y(removal),.00001));
vec3 d=max(c-removal,0.);
// Learned black-field profile (additive only): asymmetric quadratic, fitted from dark reference.
vec2 cpos=(vec2(v.x,1.-v.y)-calRect.xy)/max(calRect.zw-calRect.xy,vec2(.001));
if(calB.z>0.&&all(greaterThanEqual(cpos,vec2(0.)))&&all(lessThanEqual(cpos,vec2(1.)))){
 vec2 q=cpos*2.-1.;
 float field=clamp(calA.x+calA.y*q.x+calA.z*q.y+calA.w*q.x*q.x+calB.x*q.x*q.y+calB.y*q.y*q.y,0.,.30);
 // The optional measured grid is top-down in JSON and bottom-up in the texture.
 if(calB.w>0.)field=linearize(texture(backgroundTex,vec2(cpos.x,1.-cpos.y)).rrr).r;
 float old=Y(d);
 // Roll the subtraction down before it can erase near-black texture.
 float amount=field*calB.z*smoothstep(.002,.040,l)*(1.-smoothstep(.32,.86,l));
 float corrected=max(old-amount,old*.10);d*=corrected/max(old,.0000001);
}
float saturation=(mx(d)-min(d.r,min(d.g,d.b)))/max(mx(d),.001);
float veil=manualVeil*(1.-.75*smoothstep(.12,.6,saturation));
d*=1.-min(.84,veil/(Y(d)+.05));
// Soft toe prevents hard black clipping. Haze curve compresses excess midtone lift while anchoring white.
float yd=Y(d);float y2=yd*(1.-min(.48,floorLevel/(yd+.026))*(1.-yd));
y2=clamp(y2+hazeAmount*(y2-.38)*1.5*smoothstep(0.,.12,y2)*(1.-smoothstep(.78,1.,y2)),0.,1.);
d*=y2/max(yd,.0000001);
float desatProtect=smoothstep(.15,.7,saturation);
vec3 chroma=d-vec3(Y(d));
d=clamp(d+chroma*hazeAmount*.45*(1.-desatProtect),0.,1.);
float clean=denoiseAmount*(1.-smoothstep(.003,.035,edge))*(1.-smoothstep(.08,.40,l));d=mix(d,max(d+n-c,0.),clean);
float delta=clamp(l-Y(n),-.035,.035)*detailAmount*smoothstep(.004,.025,edge)*(1.-.65*protect);
// Bounded sharpening: reduce dark undershoot instead of creating black outlines.
delta=max(delta,-Y(d)*.10);
d=max(d+vec3(delta),0.);
// Spatial correction uses independent additive centre veil and multiplicative edge gain.
vec2 pos=(vec2(v.x,1.-v.y)-fieldRect.xy)/max(fieldRect.zw-fieldRect.xy,vec2(.001));
vec2 rad=clamp(pos*2.-1.,-1.,1.);
float rr=dot(rad,rad)*.5;
float before=Y(d);
float corrected=max(before-fieldVeil*(1.-rr),before*.40)/max(.58,1.-fieldFalloff*rr);
d*=min(1.72,corrected/max(before,.0000001));
d=clamp(d,0.,1.);
if(projectorGamma!=1.||projectorLift!=0.){d=clamp(pow(clamp(d,0.,1.),vec3(projectorGamma))+projectorLift*(1.-d),0.,1.);}
// Final fidelity guard: all passes share a single loss budget. Protect texture and shadow microcontrast.
float textureEvidence=max(smoothstep(.006,.06,localRange),smoothstep(.07,.34,localRange/(l+.025)));
float calibrated=smoothstep(.03,.50,calB.z);
float flatFloor=mix(.48,.20,calibrated);
float minimumRatio=mix(flatFloor,.96,textureEvidence);
float candidate=Y(d);float limit=l*minimumRatio;
if(candidate<limit&&l>candidate+.00001){
 float blend=clamp((limit-candidate)/(l-candidate),0.,1.)*detailGuard;
 d=mix(d,c,blend);
}
// Protect naturally near-white highlights from strong hue shifts while permitting calibrated neutralization.
float highlightProtect=smoothstep(.70,.97,l)*detailGuard*.60;
d=mix(d,c,highlightProtect);
// Smooth luma-dependent gain after the detail guard. Black stays anchored, and
// the top interval retains a positive slope even at maximum highlight reduction.
float light=Y(d);
float gain=1.+shadowGain*exp(-14.*light)-highlightCut*smoothstep(.12,.58,light)/sqrt(max(.32,light));
if(gain>1.) gain=min(gain,1./max(mx(d),.000001));
d*=gain;
vec3 encoded=encode(d);
if(cardAmount>0.){
 // Use the same encoded domain as the fitted field. Only smooth neutral
 // pixels close to the estimate take the full reduction. Preserve ink and edges.
 float base=texture(backgroundTex,vec2(pos.x,1.-pos.y)).r;
 float value=Y(raw);
 float chromaRange=mx(raw)-min(min(raw.r,raw.g),raw.b);
 float ink=max(smoothstep(.13,.30,chromaRange),smoothstep(.045,.15,value-base));
 float guard=max(ink,smoothstep(.018,.085,localRange));
 float loss=clamp((base-.025)/max(value,.003),0.,.90);
 // A matching reference targets the brightest part of the veil more strongly.
 loss=mix(loss,min(.98,loss*1.13),calB.w*smoothstep(.18,.44,base));
 float inside=step(0.,pos.x)*step(0.,pos.y)*step(pos.x,1.)*step(pos.y,1.);
 float current=texelFetch(matchTex,ivec2(0),0).r;
 encoded*=1.-cardAmount*current*loss*(1.-guard)*inside;
}
outColor=vec4(mix(raw,encoded,strength*mask(v)),1.); }`;
const compose=head+`uniform sampler2D other;uniform int mode;uniform float split;uniform float imageAspect,viewAspect;uniform bool hqScale;uniform vec2 outputSize;
vec4 cubicWeights(float t){float t2=t*t,t3=t2*t;return vec4(-.5*t+t2-.5*t3,1.-2.5*t2+1.5*t3,.5*t+2.*t2-1.5*t3,-.5*t2+.5*t3);}
// For large reductions integrate source pixels rather than point-sampling an aliased image.
vec3 areaSample(sampler2D tex,vec2 q,vec2 footprint){
 ivec2 size=textureSize(tex,0);
 vec2 center=q*vec2(size),extent=max(footprint,vec2(1.));
 if(max(extent.x,extent.y)>4.){
  vec3 sum=vec3(0.);
  for(int y=0;y<4;y++)for(int x=0;x<4;x++){
   vec2 offset=(vec2(float(x),float(y))+.5)/4.-.5;
   sum+=texture(tex,(center+offset*extent)/vec2(size)).rgb;
  }return sum/16.;
 }
 vec2 left=center-extent*.5,right=center+extent*.5;
 ivec2 first=ivec2(floor(left));vec3 sum=vec3(0.);float total=0.;
 // Width <= 4 covers at most 5 texels along either axis.
 for(int y=0;y<5;y++)for(int x=0;x<5;x++){
  ivec2 p=first+ivec2(x,y);vec2 weight=max(vec2(0.),min(right,vec2(p)+1.)-max(left,vec2(p)));
  float w=weight.x*weight.y;
  if(w>0.){sum+=texelFetch(tex,clamp(p,ivec2(0),size-1),0).rgb*w;total+=w;}
 }
 return sum/max(total,.000001);
}
vec3 resample(sampler2D tex,vec2 q,vec2 targetSize){
 if(!hqScale)return texture(tex,q).rgb;
 vec2 footprint=vec2(textureSize(tex,0))/max(targetSize,vec2(1.));
 // Exact-size presentation must not touch individual decoded samples.
 if(all(lessThan(abs(footprint-1.),vec2(.0001))))return texture(tex,q).rgb;
 if(max(footprint.x,footprint.y)>1.35)return areaSample(tex,q,footprint);
 ivec2 size=textureSize(tex,0);vec2 pos=q*vec2(size)-.5;ivec2 base=ivec2(floor(pos));vec2 f=fract(pos);
 vec4 wx=cubicWeights(f.x),wy=cubicWeights(f.y);vec3 sum=vec3(0.),lo=vec3(1.),hi=vec3(0.);
 for(int y=0;y<4;y++)for(int x=0;x<4;x++){
  vec3 t=texelFetch(tex,clamp(base+ivec2(x-1,y-1),ivec2(0),size-1),0).rgb;
  sum+=t*wx[x]*wy[y];
  if(x>=1&&x<=2&&y>=1&&y<=2){lo=min(lo,t);hi=max(hi,t);}
 }
 return clamp(sum,lo,hi);
}
void main(){vec2 q=v;vec2 displaySize=outputSize;bool original=mode==0||(mode==2&&q.x<split);
if(mode==3){original=q.x<.5;q.x=fract(q.x*2.);float h=min(1.,viewAspect/(2.*imageAspect));q.y=(q.y-.5)/h+.5;displaySize*=vec2(.5,h);if(q.y<0.||q.y>1.){outColor=vec4(0.,0.,0.,1.);return;}}
outColor=vec4(original?resample(src,q,displaySize):resample(other,q,displaySize),1.);}`;
const api={vs,copy,extract,blur,validate,restore,compose};if(typeof module!=='undefined')module.exports=api;root.FrameShaders=api;
})(globalThis);
