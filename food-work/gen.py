import json,os,time,openvino_genai as g
from PIL import Image
P=json.load(open('batch2/prompts.json'));pipe=g.Text2ImagePipeline('lcm','CPU')
for s in range(3):
    for k,p in P.items():
        out=f'batch2/{k}-{s}.webp'
        if os.path.exists(out): continue
        t=time.time()
        r=pipe.generate(p+", isolated on a pure white background, soft shadow, professional food product photo, sharp, realistic",width=512,height=512,num_inference_steps=6,rng_seed=s+1)
        Image.fromarray(r.data[0]).save(out,quality=92);print(k,s,round(time.time()-t,1),flush=True)
