import csv,re,sqlite3,json
f=lambda x:float(x) if x not in('',None) else None
D='src/israeli-nutrient-database/data/raw/'
M={r['Code']:r for r in csv.DictReader(open(D+'moh_mitzrachim.csv',encoding='utf-8-sig'))}
UN={r['smlmida']:r['shmmida'] for r in csv.DictReader(open(D+'moh_yehidot_mida.csv',encoding='utf-8-sig'))}
U={}
for r in csv.DictReader(open(D+'moh_yehidot_mida_lemitzrachim.csv',encoding='utf-8-sig')): U.setdefault(r['mmitzrach'],{})[UN[r['mida']].strip()]=f(r['mishkal'])
c=sqlite3.connect('ref/foods.sqlite')
DROP={'600','1311','8549','2849','10141','1637','4282','3247','4547'}
FIX={'873':172388,'1478':171799,'605':174055,'1297':175167,'1298':175168,'1360':171986,'2727':169704,'1653':173799,'1828':170162,'1848':170184,'8263':172430,'9440':170554,'8810':170273,'8812':170688}
FIX['1672']=c.execute("select substr(id,6) from foods where source='usda' and name_en like 'Lentils, raw%'").fetchone()[0]
for k,q in(('8213','Dates, medjool'),('2671','Buckwheat')): FIX[k]=c.execute("select substr(id,6) from foods where source='usda' and name_en=? and id not like 'usda:2%'",(q,)).fetchone()[0]
NAME={'605':('סינטה בקר, ללא שומן, לא מבושל','Beef sirloin, lean, raw')}
CODE={'X1':'8803','3821':'3820'}
out=[];g=None
for l in open('list.txt',encoding='utf-8'):
    l=l.rstrip('\n')
    if not l or l[0]=='#':continue
    if l[0]=='@': g=l[1:];continue
    code,he,en=l.split('|')[:3]; code=CODE.get(code,code)
    if code in DROP: continue
    he,en=NAME.get(code,(he,en)); r=M[code]
    v=dict(kcal=f(r['food_energy']),protein_g=f(r['protein']),carbs_g=f(r['carbohydrates']),fat_g=f(r['total_fat']),saturated_fat_g=f(r['saturated_fat']),sugars_g=f(r['total_sugars']),fiber_g=f(r['total_dietary_fiber']),sodium_mg=f(r['sodium']))
    src='moh:'+code
    if code in FIX:
        k,p,cb,ft,s,su,fb,na=c.execute('select kcal,protein,carbs,fat,saturates,sugars,fibre,sodium_mg from foods where id=?',(f'usda:{FIX[code]}',)).fetchone()
        # The US counts fiber inside the carbohydrates, an Israeli label doesn't
        v=dict(kcal=k,protein_g=p,carbs_g=round(cb-(fb or 0),2),fat_g=ft,saturated_fat_g=s,sugars_g=su,fiber_g=fb,sodium_mg=na); src=f'usda:{FIX[code]}'
        if code=='1360': v['sodium_mg']=None  # that row is the one without salt
    if code=='271': v['fiber_g']=0.0  # cream has no fiber, the file says 5.1
    if code=='285': v['sugars_g']=None
    if code=='1958': v['saturated_fat_g']=None
    alc=f(r['alcohol']) or 0
    key=re.sub(r'[^a-z0-9]+','-',en.lower()).strip('-')
    v={a:(None if b is None else round(b,1) if a!='kcal' else round(b)) for a,b in v.items()}
    calc=4*v['protein_g']+4*v['carbs_g']+9*v['fat_g']+7*alc+2*(v['fiber_g'] or 0)
    bad=[]
    if abs(calc-v['kcal'])>max(.12*v['kcal'],12): bad.append(f'ENERGY {calc:.0f}')
    if v['sugars_g'] is not None and v['sugars_g']>v['carbs_g']+1: bad.append(f"SUGAR {v['sugars_g']}>{v['carbs_g']}")
    if v['saturated_fat_g'] is not None and v['saturated_fat_g']>v['fat_g']+.1: bad.append('SAT')
    if sum(v[x] or 0 for x in('protein_g','carbs_g','fat_g','fiber_g'))>101: bad.append('MASS')
    out.append(dict(key=key,name_he=he,name_en=en,group=g,**v,alcohol_g=alc,source=src,_u=U.get(code,{}),_bad=bad,_code=code))

NO_UNIT={'1152','1932','2566','3228','3776','3807','3590'}
def units(o):
    u=o['_u'];r=[]
    # The small portion of the source is one egg
    if o['_code'] in('1570','1573'): return [{'unit':'unit','grams':48.0}]
    def add(name,*ks,lo=3,hi=350):
        for k in ks:
            if k in u and lo<=u[k]<=hi: r.append({'unit':name,'grams':round(u[k],1)});return
    if o['_code'] not in NO_UNIT:
        add('unit','יחידה בינונית','יחידה',lo=1 if o['group']=='nuts_oils' else 3)
        add('slice','פרוסה','פרוסה בינונית',lo=8)
    add('tub','גביע')
    add('cup','כוס','כוס קצוץ','כוס קוביות'); add('tbsp','כף'); add('tsp','כפית',lo=2)
    return r[:3]
# What people type that isn't in the name. The search finds the start of a word, so a plural is here only when it changes the word
ALIASES=[
(r'^חזה עוף|^ירך עוף|^כבד עוף','בשר פרגית' ,r'^ירך'),(r'^חזה עוף|^ירך עוף|^כבד עוף|^חזה הודו|^בקר|^סינטה','בשר',None),
(r'^סינטה','סטייק',None),(r'^בקר טחון','בשר טחון המבורגר ',None),(r'^סלמון|^טונה|^אמנון|^סרדינים','דג דגים',None),(r'^אמנון','טילפיה',None),
(r'^ביצה','ביצים',None),(r'^ביצה מטוגנת','חביתה ביצת עין מקושקשת',None),(r'^ביצה קשה','ביצים קשות',None),(r'^חלבון ביצה','חלבונים',None),
(r"^קוטג|^מוצרלה|^פטה|^פרמזן|^ריקוטה|^גבינה",'גבינה גבינות',None),(r"^קוטג",'קוטג',None),(r'^פטה','',None),(r'^גבינה צהובה','גאודה',None),(r'^משקה סויה','חלב סויה',None),(r'^שמנת מתוקה','קצפת',None),
(r'^פסטה','ספגטי מקרוני',r'^פסטה($|,)'),(r'^פסטה','ספגטי מקרוני',None),(r'^אטריות','נודלס פסטה',None),(r'^שיבולת','קוואקר',None),(r'^קורנפלקס','דגני בוקר',None),(r'^פריכיות','פריכית',None),
(r'^לחם','לחמים טוסט',None),(r'^פיתה','פיתות לחם',None),(r'^בגט','לחם באגט',None),(r'^חלה','חלות לחם',None),(r'^טורטיה','טורטיות',None),
(r'^עגבנייה','עגבניות עגבניה',None),(r'^מלפפון','מלפפונים',None),(r'^פלפל','גמבה פלפלים',r'אדום'),(r'^בטטה','בטטות',None),(r'^תפוח אדמה','תפוחי אדמה תפוד תפוא',None),(r'^תפוח עץ','תפוחים',None),
(r'^קישוא','זוקיני קישואים',None),(r'^חציל','חצילים',None),(r'^כרובית','כרוביות',None),(r'^גזר','גזרים',None),(r'^פטריות','פטרייה',None),(r'^סלק','סלקים',None),
(r'^בננה','בננות',None),(r'^תפוז','תפוזים',None),(r'^קלמנטינה','קלמנטינות מנדרינה',None),(r'^אשכולית','אשכוליות',None),(r'^נקטרינה','נקטרינות',None),(r'^ענבים','ענב',None),(r'^תות','תותים',None),(r'^אוכמניות','בלוברי',None),(r'^תמר','תמרים',None),(r'^זיתים','זית',None),
(r'^אגוזי|^שקדים|^פיסטוק|^בוטנים','אגוזים פיצוחים',None),(r'^אגוזי קשיו','קשיו',None),(r'^אגוזי לוז','לוז',None),(r'^חמאת בוטנים','פינאט',None),(r'^טחינה','טחינה',None),
(r'^קולה','קוקה פפסי',None),(r'^קולה בלי','דיאט',None),(r'^קטשופ','קטצופ',None),(r'^ריבה','ריבות',None),
]
def aliases(name):
    have=set(re.sub(r"['’׳\"״(),%]",'',name).split()); r=[]
    for pat,words,also in ALIASES:
        if re.search(pat,name) and (also is None or re.search(also,name)): r+=[w for w in words.split() if w not in have and w not in r]
    return r
bad=[o for o in out if o['_bad']]; assert not bad,bad
F=[]
for o in out:
    o['units']=units(o); o['aliases_he']=aliases(o['name_he']); alc=o.pop('alcohol_g'); 
    if alc: o['alcohol_g']=alc
    src=o.pop('source'); o['source']=src
    F.append({k:v for k,v in o.items() if k[0]!='_'})
assert len({o['key'] for o in F})==len(F)
open('/home/claude/smartlift/backend/data/foods.json','w',encoding='utf-8').write('[\n'+',\n'.join('  '+json.dumps(o,ensure_ascii=False) for o in F)+'\n]\n')
import sys
print(len(F),sum(o['source'][0]=='u' for o in F)); print([o['name_he'] for o in F if not o['units']])
for o in F[::17]: print(o)
