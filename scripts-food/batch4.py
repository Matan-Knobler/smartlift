import openvino_genai as g,os
from PIL import Image
P={"peanut-puffs":"a small pile of short light tan puffed corn sticks, smooth airy peanut butter puffs, in a white bowl",
"wafers":"several rectangular crispy wafer biscuits with thin layers of chocolate cream, grid pattern on top",
"matzah":"one single large thin square matzo flatbread with straight rows of tiny holes and brown toasted spots, top view",
"ice-pop":"one rectangular red fruit popsicle on a flat wooden stick",
"eggplant-salad":"a bowl of creamy smooth roasted eggplant dip, baba ganoush, swirled, with olive oil and parsley, top view"}
pipe=None
for s in (0,1):
    for k,p in P.items():
        f=f'batch4/{k}-{s}.webp'
        if os.path.exists(f): continue
        pipe=pipe or g.Text2ImagePipeline('lcm','CPU')
        r=pipe.generate(p+", isolated on a pure white background, professional food product photo, sharp, realistic",width=512,height=512,num_inference_steps=6,rng_seed=s+11)
        Image.fromarray(r.data[0]).save(f,quality=92);print(k,s,flush=True)
