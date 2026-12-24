import subprocess,re,json,runpy,sys
sys.argv=['cut.py']; g=runpy.run_path('cut.py'); out=g['out']
words=lambda s:[w for w in re.split(r'[ ,()/%]+',re.sub(r"[\"'’׳״`]",'',s)) if w]
EXTRA={'2281':['אוראו'],'4694':['באונטי'],'8284':['נוטלה'],'4776':['M&M'],'4734':['M&M'],'9734':['המבורגר'],'8840':['ביצה שלוקה'],'1382':[],'3565':['זנגוויל'],'9525':['ספרייט','פאנטה','סבן אפ'],'9640':['רד בול','XL'],'8697':['פילדלפיה'],'549':['פילדלפיה'],'1954':['לאפה'],'9626':['סודה בטעמים']}
for f in out:
    old=f.pop('old',None)
    if old is None: continue
    new=set(words(f['name_he'])); k=f['key'][4:]
    # what it was called before, so typing דג or לחמניה or a Latin name still finds it
    head=[w for w in words(re.split(r'[,(]',old)[0]) if w not in new and len(w)>1 and w not in('עם','ללא','בלי','או','שומן')]
    latin=[w for w in words(old) if re.fullmatch(r"[A-Za-z&]{3,}",w)]
    have=f['aliases_he']
    for a in [*head,*latin,*EXTRA.get(k,[])]:
        if a not in have and a not in new: have.append(a)
    f['aliases_he']=[a for a in have if a not in new]
for f in out:
    if f['key'].startswith('beef-ground') or 'טחון' in f['name_he']: f['aliases_he']=[a for a in f['aliases_he'] if a!='המבורגר']
def move(k,before):
    o=next(x for x in out if x['key']==f'moh-{k}'); out.remove(o); out.insert(next(i for i,x in enumerate(out) if x['key']==f'moh-{before}'),o)
move(9734,8323)
open('/home/claude/smartlift/backend/data/foods.json','w',encoding='utf-8').write('[\n'+',\n'.join('  '+json.dumps(o,ensure_ascii=False) for o in out)+'\n]\n')
used={o['picture'] for o in out}
import os,glob
d='/home/claude/smartlift/frontend/public/assets/foods-1'
gone=[p for p in glob.glob(d+'/*') if os.path.splitext(os.path.basename(p))[0] not in used]
print('foods',len(out),'pictures to delete',len(gone),'of',len(os.listdir(d)),'missing',[u for u in used if not any(os.path.exists(f'{d}/{u}{e}') for e in('.webp','.png','.jpg','.avif'))])
if '--del' in os.environ.get('X',''):
    for p in gone: os.remove(p)
