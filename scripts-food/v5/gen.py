import os,time,sys,openvino_genai as g
from PIL import Image
from prompts import P,P2,P3
import json
W=json.load(open('togen.json'))
pipe=g.Text2ImagePipeline('../lcm','CPU')
for s in (0,1):
    for k,p in {**P,**P2,**P3}.items():
        if k not in W: continue
        f=f'gen/{k}-{s}.webp'
        if os.path.exists(f): continue
        t=time.time()
        r=pipe.generate(p+", isolated on a pure white background, professional food product photo, sharp, realistic",width=512,height=512,num_inference_steps=6,rng_seed=s+11)
        Image.fromarray(r.data[0]).save(f,quality=92); print(k,s,round(time.time()-t,1),flush=True)
