import json,collections,random,sys
x=json.load(open('/home/claude/smartlift/backend/data/foods.json'))
m=[o for o in x if o['key'].startswith('moh-')]
by=collections.defaultdict(list)
for o in m:
    if o['picture']: by[o['picture']].append(o['name_he'])
print('with picture',sum(map(len,by.values())),'of',len(m))
random.seed(2)
for k in sys.argv[1:]: print(k,len(by[k]),' ; '.join(random.sample(by[k],min(5,len(by[k])))))
