import json,re,collections
from families import *
r=json.load(open('merged.json')); by={o['key']:o for o in r}
code=lambda o:int(o['key'][4:]) if o['key'].startswith('moh-') else None
gone=set(); done=set(); missing=[]
for pat,keep in FAM:
    keep={k:v for k,v in keep.items() if v}
    m=[o for o in r if o['group']=='moh' and (re.search(pat,o['name_he']) or re.search(pat,re.sub(r'^(\S+),',r'\1',o['name_he']))) and o['key'] not in gone and o['key'] not in done]
    stay=[]
    for k,name in keep.items():
        o=by.get(f'moh-{k}')
        if o is None: missing.append((k,name)); continue
        o['old']=o['name_he']; o['name_he']=name; done.add(o['key']); gone.discard(o['key']); stay.append(o)
    for o in m:
        if o['key'] not in done: gone.add(o['key'])
    # In the order they are written here: what people eat most is first
    at=sorted(r.index(o) for o in stay)
    for i,o in zip(at,stay): r[i]=o
for o in r:
    if o['group']=='moh' and o['key'] not in done and re.search(DROP,o['name_he']): gone.add(o['key'])
for k,v in NAMES.items():
    o=by.get(f'moh-{k}')
    if v and o and o['key'] not in done: o['old']=o['name_he']; o['name_he']=v; done.add(o['key'])
    elif v and not o: missing.append((k,v))
res=[o for o in r if o['key'] not in gone]
CUT=open('cut.txt','w')
for o in r:
    if o['key'] in gone: CUT.write(o['name_he']+'\n')
for o in res: o['name_he']=re.sub(r'\s+,',',',re.sub(r',(?=[^\s\d])',', ',re.sub(r'\s+',' ',o['name_he']))).strip(' ,')
c=collections.Counter(o['name_he'] for o in res)
print('missing',missing); print('same name',[n for n,k in c.items() if k>1])
print(len(r),'->',len(res))
json.dump(res,open('applied.json','w'),ensure_ascii=False)
