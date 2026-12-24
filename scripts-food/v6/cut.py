import json,re,sys
from rules import FOODS
foods=json.load(open('/home/claude/food/v6/before.json'))
by={f['key']:f for f in foods}
keep={}
for line in open('keep.txt',encoding='utf-8'):
    if line.startswith('#'): continue
    for m in re.finditer(r'(?<!\S)(\d+)(?:=(.*?))?(?=\s+\d+(?:=|\s)|\s*$)',line):
        if m[1] in keep: print('twice',m[1])
        keep[m[1]]=(m[2] or '').strip()
missing=[k for k in keep if 'moh-'+k not in by]
print('kept',len(keep),'missing',missing)
out=[]
for f in foods:
    if f['group']!='moh': out.append(f); continue
    k=f['key'][4:]
    if k in keep:
        f=dict(f); f['old']=f['name_he']
        if keep[k]: f['name_he']=keep[k]
        out.append(f)
import collections
d=[n for n,c in collections.Counter(f['name_he'] for f in out).items() if c>1]; print('same name',d,'total',len(out))
if len(sys.argv)>1:
    for f in out:
        if 'old' in f: print(f['key'][4:],f['name_he'],'|',f['old'][:80],'|',f['name_en'][:50],'|',f['kcal'],f['protein_g'],f['carbs_g'],f['fat_g'])
