import json,os
from PIL import Image,ImageDraw
from rembg import remove,new_session
s=new_session('isnet-general-use')
P=[k for k in json.load(open('batch2/prompts.json')) if k not in('jachnun','shawarma','sufganiyah','rugelach')]
os.makedirs('batch2/final',exist_ok=True)
for k in P:
    src={'cheese-bureka':'r5','potato-bureka':'r5'}.get(k,'0')
    im=remove(Image.open(f'batch2/{k}-{src}.webp').convert('RGB'),session=s)
    im.putalpha(im.getchannel('A').point(lambda v:0 if v<60 else v));im=im.crop(im.getbbox())
    side=int(max(im.size)*1.12);bg=Image.new('RGBA',(side,side),'white');bg.alpha_composite(im,((side-im.width)//2,(side-im.height)//2))
    bg.convert('RGB').resize((192,192),Image.LANCZOS).save(f'batch2/final/{k}.webp',quality=82,method=6)
W=Image.new('RGB',(6*200,-(-len(P)//6)*216),'white');D=ImageDraw.Draw(W)
for i,k in enumerate(P):
    x,y=i%6*200,i//6*216;W.paste(Image.open(f'batch2/final/{k}.webp'),(x+4,y+4));D.text((x+8,y+200),k,fill='black')
W.save('batch2/new-food-pictures.png');print(len(P))
