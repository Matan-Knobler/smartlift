# Cuts out the background and writes the 192px picture. Usage: process.py key=source ...
import sys,numpy as np
from scipy import ndimage
from PIL import Image
from rembg import remove,new_session
OUT='/home/claude/smartlift/frontend/public/assets/foods-1/'
s=new_session('isnet-general-use')
for arg in sys.argv[1:]:
    k,src=arg.split('=')
    im=remove(Image.open(src).convert('RGB'),session=s)
    # Pieces of the background that stayed next to the dish
    al=np.array(im.getchannel('A')); lab,n=ndimage.label(al>60); size=np.bincount(lab.ravel()); size[0]=0; al=np.where(size[lab]<.12*size.max(),0,al).astype(np.uint8)
    im.putalpha(Image.fromarray(al))
    im.putalpha(im.getchannel('A').point(lambda v:0 if v<60 else v));im=im.crop(im.getbbox())
    side=int(max(im.size)*1.12);bg=Image.new('RGBA',(side,side),'white');bg.alpha_composite(im,((side-im.width)//2,(side-im.height)//2))
    bg.convert('RGB').resize((192,192),Image.LANCZOS).save(OUT+k+'.webp',quality=82,method=6)
    print(k)
