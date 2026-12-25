"""Generate deterministic, silent visual ground truth and a degraded fixture."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
ROOT=Path(__file__).resolve().parents[1]
def encode(a):return np.uint8(np.clip(np.where(a<=.0031308,a*12.92,1.055*np.maximum(a,0)**(1/2.4)-.055),0,1)*255+.5)
def linear(a):return np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4)
def fixture():
 w,h=640,360
 ref=Image.new('RGB',(w,h),(12,13,15));d=ImageDraw.Draw(ref)
 d.rectangle((220,135,420,155),fill=(250,250,250));d.rectangle((245,165,395,177),fill=(250,250,250));d.rectangle((80,230,155,245),fill=(220,26,15));d.rectangle((490,230,570,245),fill=(28,150,225))
 a=linear(np.asarray(ref)/255.)
 spread=np.asarray(Image.fromarray(encode(a)).filter(ImageFilter.GaussianBlur(14)))/255.
 # Blur in actual linear space using scipy (test dependency only).
 from scipy.ndimage import gaussian_filter
 spill=gaussian_filter(a,(14,14,0))
 corrupt=np.clip(a+spill*.43+.012,0,1)
 return ref,Image.fromarray(encode(corrupt))
if __name__=='__main__':
 out=ROOT/'tests'/'fixtures';out.mkdir(exist_ok=True)
 for n,im in zip(['clean','degraded'],fixture()):im.save(out/(n+'.png'))
 print(out)
