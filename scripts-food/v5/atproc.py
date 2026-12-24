# The collection's pictures on a clean white, at the size the site shows
import json,sys,numpy as np
from PIL import Image
OUT='/home/claude/smartlift/frontend/public/assets/foods-1/'
for k in json.load(open('toatlas.json')):
    a=np.asarray(Image.open(f'at/{k}.webp').convert('RGB')).astype(np.float32)
    edge=np.concatenate([a[:6].reshape(-1,3),a[-6:].reshape(-1,3),a[:,:6].reshape(-1,3),a[:,-6:].reshape(-1,3)])
    white=np.clip(np.percentile(edge,20,axis=0),215,255)-3
    a=np.clip(a*255/white,0,255).astype(np.uint8)
    ys,xs=np.where(a.min(axis=2)<244); x0,x1,y0,y1=xs.min(),xs.max()+1,ys.min(),ys.max()+1
    im=Image.fromarray(a[y0:y1,x0:x1]); side=int(max(im.size)*1.1); bg=Image.new('RGB',(side,side),'white'); bg.paste(im,((side-im.width)//2,(side-im.height)//2))
    bg.resize((192,192),Image.LANCZOS).save(OUT+k+'.webp',quality=82,method=6)
