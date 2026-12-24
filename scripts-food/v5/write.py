import json,re,collections
r=json.load(open('pictured.json'))
def move(k,before):
    o=next(x for x in r if x['key']==f'moh-{k}'); r.remove(o); r.insert(next(i for i,x in enumerate(r) if x['key']==f'moh-{before}'),o)
move(293,358); move(307,358); move(301,358); move(4353,1784)
ORDER=['key','name_he','name_en','group','kcal','protein_g','carbs_g','fat_g','saturated_fat_g','sugars_g','fiber_g','sodium_mg','alcohol_g','units','aliases_he','picture','source']
src=json.load(open('before.json')); order=list(src[-1].keys()); print(order)
out=[]
for o in r:
    o['name_en']=re.sub(r'\s+',' ',o['name_en'].replace('Yoghurt','Yogurt').replace('yoghurt','yogurt').replace('icecream','ice cream').replace('Shnitzel','Schnitzel').replace('shnitzel','schnitzel').replace('humus','hummus').replace('Humus','Hummus')).strip()
    known=set(re.split(r'[ ,()/]+',re.sub(r"[\"'’׳״`]",'',o['name_he'])))
    o['aliases_he']=[a for a in o['aliases_he'] if a not in known]
    out.append({k:v for k,v in o.items() if k not in('old','fresh')})
for k in('name_he','name_en'):
    c=collections.Counter(o[k] for o in out); d=[n for n,x in c.items() if x>1]; print(k,'twice',d)
assert all(o['picture'] for o in out)
open('/home/claude/smartlift/backend/data/foods.json','w',encoding='utf-8').write('[\n'+',\n'.join('  '+json.dumps(o,ensure_ascii=False) for o in out)+'\n]\n')
print(len(out))
