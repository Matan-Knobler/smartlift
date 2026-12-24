# One line per dish: rows that differ only in how it was made, who makes it or a side detail, with about the same values, become one
import json,re,collections,sys
F=json.load(open('before.json'))
exec(re.search(r"(OIL=.*?)\ndef clean",open('../more.py').read(),re.S)[1].replace("BRANDS=brands_of()","BRANDS=set()")) if False else None
src=open('../more.py').read()
BR=re.search(r"words=\((.*?)\)\.split|words=\('(.*?)'",src,re.S)
brands=set(w for w in re.findall(r"[א-תA-Z'\"\\]+",(BR.group(1) or BR.group(2))) )
brands|=set("אסם תנובה שטראוס עלית גד תלמה קנור אנג'ל נסטלה טרה סנפרוסט טבעול מעדנות פילסברי מיקי צבר שמיר אחלה יחיעם זוגלובק שופרסל שגב יונה ויליגר מאמא יטבתה מולר דנונה ברמן ודש פריגת פרינוק ויסוצקי יכין וילי פוד סוגת מאסטר שף דלידג אילתית מן מזרע מעדני טירת צבי תפוגן תוצרת הארץ כרמית אלפרו קלוגס טעמן בייגל נביעות יד מרדכי עמק עין בר דגנית".split())
METHOD=set("""אפוי אפויה אפויים אפויות מבושל מבושלת מבושלים מבושלות מטוגן מטוגנת מטוגנים מטוגנות צלוי צלויה צלויים צלויות בגריל גריל קלוי קלויה קלויים קלויות מאודה מאודים מאודות מוקפץ מוקפצים מוקפצות
ביתי ביתית ביתיים ביתיות אמיתי אמיתית אמיתיות אמיתיים מעודן בציפוי ציפוי מצופה מצופים פריך פריכה דק דקה ענק קריספי מוכן מוכנה מוכנים מוכנות לחימום להכנה לאפיה לטיגון או לגריל קפוא קפואה קפואים קפואות
טרי טריה טרייה טריות טריים מרסק ורסק רסק משימורי שימורי ושימורי משומר משומרת משומרים משומרות מסונן מסוננים בסגנון סגנון רגיל רגילה רגילים כל הטעמים בטעמים שונים בטעם טבעי עם ב ו של על האש ללא בלי תוספת מלח שמן ושמן בשמן זית קנולה סויה חמניות תירס_ מרגרינה במרגרינה ומרגרינה חמאה_ בבלילה פירורי לחם_ מתובל מתובלת מתובלות מתובלים אחר אחרים וכו כולל מועשר מועשרת מועשרים ומועשר קצוץ קצוצה חתוך חתוכה פרוס פרוסה שלם_ בתנור במחבת במיקרוגל בקליפה עור_ עמיד טעמי במים מי מים_ מותפח מהיר בישול אינסטנט ביצוע חם קר""".split())
HE=lambda s: re.sub(r"[\"'’׳״`]","",s)
brands={HE(b) for b in brands}
def words(o):
    s=HE(o['name_he']); s=re.sub(r'\d+(\.\d+)?%?( שומן)?',' ',s)
    s=re.sub(r'(פירורי לחם|מיץ לימון|בשמן \S+|שמן (קנולה|סויה|זית|חמניות|תירס|צמחי))',' ',s)
    w=re.split(r'[ ,()/\-.]+',s)
    r=[]
    for x in w:
        if not x or x in METHOD or x in brands: continue
        if x[0] in 'ובה' and len(x)>3 and (x[1:] in METHOD): continue
        # one or many, his or hers
        x=re.sub(r'(ות|ים|יה|ייה|ה)$','',x) if len(x)>4 else x
        r.append(x)
    return frozenset(r)
RAW=re.compile(r'יבש|לא מבושל|אבקה|אבקת|מיובש|תרכיז|ללא גלוטן|ללא סוכר|דיאט')
def state(o): return tuple(sorted(set(RAW.findall(o['name_he']))))
def near(a,b,t=1.0):
    return abs(a['kcal']-b['kcal'])<=t*max(.15*max(a['kcal'],b['kcal']),15) and all(abs(a[k]-b[k])<=t*lim for k,lim in(('protein_g',4),('carbs_g',5),('fat_g',4)))
def plain(o):
    n=o['name_he']; toks=re.split(r'[ ,()/]+',HE(n))
    return (sum(t in brands for t in toks)+('/' in n)*1, len(n))
out=[o for o in F if o['group']!='moh']; pool=[o for o in F if o['group']=='moh']
PCT=lambda o: [float(x) for x in re.findall(r'(\d+(?:\.\d+)?)%',o['name_he'])]
def norm(x): return re.sub(r'(ות|ים|יה|ייה|ה)$','',x) if len(x)>4 else x
# A word that names a food: a dish with it is another dish
FOODWORD=collections.Counter()
for o in F: FOODWORD[norm(re.split(r'[ ,()/\-.]+',HE(o['name_he']))[0])]+=1
MORE="""עוף בקר הודו כבש עגל אווז ברווז חזיר ירך כרע שוק כנף כנפיים גב חזה כבד לב קורקבן לשון צוואר אנטריקוט סינטה פילה צלעות אסאדו שריר זנב מוח כליות טחול
סלמון טונה בקלה אמנון מושט נסיכת נילוס סול בורי קרפיון ברבוניה דניס לברק סרדין מקרל הרינג פורל לוקוס הליבוט שומשום טחינה צנובר פיסטוק לוז פקאן מלך קשיו מקדמיה בוטן
וניל קוקוס קרמל נוגט טופי מוקה קפוצינו אספרסו לימון ליים תות פטל מנגו אפרסק ענב תפוז קיווי אננס בננה דבש סילאן ריבה קינמון זנגביל הל שוקולד קקאו לבן מריר חלב סוכר מתוק ממותק מלוח חמוץ חריף
פטרי בצל גזר דלעת תרד ברוקולי כרובית קישוא תירס אפונה עדש פול חומוס שעועית כוסמין שיפון כוסמת שיבולת חיטה מלא מלאה קל דל חלבון ביצה חלמון גבינה בולגרית צהובה קוטג מוצרלה פטה פרמזן עיזים עזים כבשים צאן
עגבני עגבניות רוטב מיונז שמנת קרם פודינג דגן דגנים סובין פשתן אגוז צימוק פרג תפוא אדמה בטטה חציל פלפל סלרי שום חלומי מצה פירות ירק נקניק סלמי פסטרמה בייקון סויה טופו קציצ עצם עור שמן יין לייט דיאט בלאדי""".split()
FOOD={w for w in FOODWORD}|{norm(w) for w in MORE}|{x for w in MORE for x in (w,)}
def foody(t):
    if t in FOOD or norm(t) in FOOD: return True
    return len(t)>3 and t[0] in 'ובהלמ' and (t[1:] in FOOD or norm(t[1:]) in FOOD)
OILS=re.compile(r'^(שמן|תבלינים|משקה|סירופ|מיץ|נקטר|סוכריות|מים|תה|תוסף)')
DETAIL=set('''לא חי נאכל נאכלו גבעול בסידן וסידן טעמ בית השיט טוב פרוו לאכיל קלח וקלח כפרי כפרית מעודנת וגרעינ גרעינ דרום בני יבנה גם וגם גום תוספ נטול_ בהכנ הכנה סמיכ דליל שלב באניס למריח דלת ביו עשיר בכוס נמס KELLOGGS QUAKER POST פנינ מקומח אדים באד גלעין מקפוא אחיד_ בויטמינ ויטמינ E A עינת קלו_ ביס לתנור קראנצ יורק ניו דן ים אקטיב פעם במתיק מעול הבית דגש ישראלי_ הגדול סמיר בחמא עצמ_ בליל שלמ חתוכ ועוד העמק בלובנד חביל בחביל מזול ראוי שאינם חלק טבלי_ נוזל_ דקו בסיסית תוש הודית_ צפאטי_ מהיר parboiled אריז אקסטר חבית שלמה בערך פרוס לבישול בקרטון מועשר מהדרין דלי שלי קלסיק JOY טוויגי הגליל מגד פשוט סבתא דני תופין פילטר קלה_ מבושל Carrot וגבעול גוניור כל בואקום הדוק הים דגת סטאר בוסטון אמריקא_ מסוננת Puree_ מקולפ קובי_ בלבד לקדיר נתח_ מאמא הסוג מקלונ_ פרומין דקדפ_ רשרש_ תמי באויר הוכן מתערובת סיגנון להקפצ לפשטיד_ מרי_ אותי גיל_ פסולת ועל טריי שקי SPLEND צופר_ עדין לשבע_ אגו_ אפו חפיס סוג תערובת קפאין_ למיקרוגל מילוי_ חרצנ וחרצנ תרמיל_ מוחמץ_ צח גולדבנד מחמא חתוכות לקט מיובא פורטבלו שמפיניון מזוגג קצו'''.split())
DETAIL={x for x in DETAIL if not x.endswith('_')}
def bare(t): return t[1:] if len(t)>3 and t[0] in 'ובל' and foody(t) and not (t in FOOD) else t
def similar(a,b):
    if OILS.match(a['name_he']): 
        if words0(a)!=words0(b): return False
    pa,pb=PCT(a),PCT(b)
    if pa and pb and min(abs(x-y) for x in pa for y in pb)>.5: return False
    if bool(pa)!=bool(pb) and abs(a['fat_g']-b['fat_g'])>1: return False
    if state(a)!=state(b): return False
    diff={bare(t) for t in words(a)}^{bare(t) for t in words(b)}
    return diff<=DETAIL
def words0(o): return frozenset(norm(x) for x in re.split(r'[ ,()/\-.]+',HE(o['name_he'])) if x and x not in brands)
by=collections.defaultdict(list); keep={}; log=[]
for o in pool: by[norm(HE(o['name_he'].split()[0].strip(',')))].append(o)
base=collections.defaultdict(list)
for o in out: base[norm(HE(o['name_he'].split()[0].strip(',')))].append(o)
for k,rows in by.items():
    order={o['key']:i for i,o in enumerate(rows)}
    rows=sorted(rows,key=plain); kept=[]
    for o in rows:
        # The closest of the ones that stay
        c=[p for p in base[k]+kept if near(p,o,1.0) and similar(p,o)]
        same=min(c,key=lambda p:(len(words(p)^words(o)),abs(p['kcal']-o['kcal']))) if c else None
        if same is None: kept.append(o); keep[o['key']]=o; continue
        log.append((same['name_he'],o['name_he'],same['kcal'],o['kcal']))
        if same['group']=='moh':
            have=set(re.split(r'[ ,()/]+',HE(same['name_he'])))|set(same['aliases_he'])
            for w in re.split(r'[ ,()/]+',HE(o['name_he']))+o['aliases_he']:
                if w in brands and w not in have: same['aliases_he'].append(w); have.add(w)
            if not same['units']: same['units']=o['units']
        if same.get('picture') is None: same['picture']=o['picture']
res=[o for o in F if o['group']!='moh' or o['key'] in keep]
json.dump(res,open('merged.json','w'),ensure_ascii=False)
print(len(F),'->',len(res),'no picture',sum(not o['picture'] for o in res))
json.dump(log,open('log.json','w'),ensure_ascii=False)

c=collections.Counter()
