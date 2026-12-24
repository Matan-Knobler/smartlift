import openvino_genai as g
from PIL import Image
R={"cabbage-rolls":"three stuffed cabbage leaf rolls in red tomato sauce, neatly wrapped green cabbage parcels, on a white plate","hamantaschen":"three triangle shaped jam filled butter cookies, folded corners, dark filling in the center","porridge":"a white bowl of creamy cooked oatmeal with milk and cinnamon, smooth and thick","potato-chips":"thin golden potato chips in a white bowl, top view","popsicle":"three colorful fruit ice pops with wooden sticks lying on a white table, top view","ice-cream-bar":"a chocolate covered ice cream popsicle with a bite taken, showing white vanilla ice cream, wooden stick, lying flat, top view","chocolate-wafer":"four chocolate coated wafer fingers, one broken to show wafer layers"}
pipe=g.Text2ImagePipeline('../lcm','CPU')
for k,p in R.items():
    for s in (21,22,23):
        r=pipe.generate(p+", isolated on a pure white background, professional food product photo, sharp, realistic",width=512,height=512,num_inference_steps=7,rng_seed=s)
        Image.fromarray(r.data[0]).save(f'gen/{k}-{s}.webp',quality=92)
W=[f'gen/{k}-{s}.webp' for k in R for s in(21,22,23)]
im=Image.new('RGB',(7*190,3*190),'white')
for i,f in enumerate(W): im.paste(Image.open(f).resize((186,186)),(i//3*190,i%3*190))
im.save('retry.png')
