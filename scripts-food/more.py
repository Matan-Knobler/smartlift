# Adds every other dish of the Ministry of Health to foods.json, one line per dish. Run after build.py
import csv,json,os,re,statistics,collections
f=lambda x:float(x) if x not in('',None) else None
D='src/israeli-nutrient-database/data/raw/'
R=list(csv.DictReader(open(D+'moh_mitzrachim.csv',encoding='utf-8-sig')))
UN={r['smlmida']:r['shmmida'].strip() for r in csv.DictReader(open(D+'moh_yehidot_mida.csv',encoding='utf-8-sig'))}
U={}
for r in csv.DictReader(open(D+'moh_yehidot_mida_lemitzrachim.csv',encoding='utf-8-sig')): U.setdefault(r['mmitzrach'],{})[UN[r['mida']]]=f(r['mishkal'])
PATH='/home/claude/smartlift/backend/data/foods.json'
CURATED=[o for o in json.load(open(PATH,encoding='utf-8')) if not o['key'].startswith('moh-')]

OIL=r'(?:ו|עם |ב)?(?:שמן (?:קנולה|סויה|זית|חמניות|תירס|שומשום|צמחי)|ב?שמן(?![א-ת])|ו?מרגרינה(?: רכה)?|ו?חמאה)'
DROP_PART=re.compile(r'^(?:עם |ללא |בלי )?(?:תוספת )?(?:מלח|שומן|שמן)(?: בבישול)?$|^ללא תוספת (?:שומן|שמן)(?: בבישול)?$|^(?:עם|ללא) תוספת מלח$|^לפנ\b.*$|^נאכל (?:עם|ללא) (?:שומן|עור)$|^לתעשייה$')
def brands_of():
    last=collections.Counter(r['shmmitzrach'].split(',')[-1].strip() for r in R if ',' in r['shmmitzrach'])
    words=('אסם תנובה שטראוס עלית גד תלמה קנור אנג\'ל נסטלה טרה סנפרוסט טבעול מעדנות פילסברי צוריאל פלדמן מיקי צבר TUSSO פריגת שמיר B&D יטבתה אלפרו מגאפארם יחיעם יונה כרמית ספרינג דוידוביץ איזיליין זוגלובק פריניב שומרון תופינית פיראוס המחלבה מולר אביב הדסה כפיר גת אילת ברמן הרדוף מטרנה').split()+['עוף טוב','מאמא עוף','טיבון ויל','טירת צבי','עוף העמק','ורד הגליל','דגנית עין בר','בייגל בייגל','מעדני מזרע',"בן & ג'ריס",'חברת ירושלים לשומשום',"בונז'ור"]
    return set(words)
BRANDS=brands_of()
def clean(name):
    parts=[p.strip() for p in re.split(r',(?![^()]*\))',name) if p.strip()]
    brands=[];keep=[]
    for i,p in enumerate(parts):
        each=[b.strip() for b in p.split('/')]
        if i and all(b in BRANDS for b in each): brands+=each; continue
        if i and DROP_PART.match(p): continue
        p=re.sub(r' (?:ללא|בלי) תוספת (?:שומן|שמן)(?: בבישול)?| (?:עם|ללא) תוספת מלח| (?:ללא|בלי) שמן$','',p)
        p=re.sub(r' (?:עם |ב|ו)(?:שמן (?:קנולה|סויה|זית|חמניות|תירס|שומשום|צמחי)|מרגרינה)(?![א-ת])','',p)
        keep.append(p.strip())
    return ', '.join(k for k in keep if k), brands

def key_of(name): return re.sub(r'["\'’׳״`,()]','',name.lower()).split()
SKIP=re.compile(r'^FFQ|^תמ"?[לי]|תמ״|לתעשייה|^חלב אם$')
used={o['source'].split(':')[1] for o in CURATED}|{'8803','3820'}
have={' '.join(key_of(o['name_he'])) for o in CURATED}

def values(r):
    v=dict(kcal=f(r['food_energy']),protein_g=f(r['protein']),carbs_g=f(r['carbohydrates']),fat_g=f(r['total_fat']),saturated_fat_g=f(r['saturated_fat']),sugars_g=f(r['total_sugars']),fiber_g=f(r['total_dietary_fiber']),sodium_mg=f(r['sodium']))
    if any(v[a] is None for a in('kcal','protein_g','carbs_g','fat_g')): return None
    v={a:(None if b is None else round(b,1) if a!='kcal' else round(b)) for a,b in v.items()}
    alc=round(f(r['alcohol']) or 0,1)
    parts=sum(v[x] or 0 for x in('protein_g','carbs_g','fat_g','fiber_g'))+alc
    calc=4*v['protein_g']+4*v['carbs_g']+9*v['fat_g']+7*alc+2*(v['fiber_g'] or 0)
    if parts>101 or abs(calc-v['kcal'])>max(.12*v['kcal'],12): return None
    if v['sugars_g'] is not None and v['sugars_g']>v['carbs_g']+1: return None
    if v['saturated_fat_g'] is not None and v['saturated_fat_g']>v['fat_g']+.1: return None
    if alc: v['alcohol_g']=alc
    return v

def units(u):
    r=[]
    def add(name,*ks,lo=3,hi=350):
        for k in ks:
            if k in u and lo<=u[k]<=hi: r.append({'unit':name,'grams':round(u[k],1)});return
    add('unit','יחידה בינונית','יחידה');add('slice','פרוסה','פרוסה בינונית',lo=8);add('tub','גביע')
    add('cup','כוס','כוס קצוץ','כוס קוביות');add('tbsp','כף');add('tsp','כפית',lo=2)
    return r[:3]

# The new pictures, by what the dish is called. A dish without one shows the plain icon
PICTURES=[('schnitzel',r'^שניצל (?!.*(?:ירק|תירס|סויה|מן הצומח|טבעול|תרד|ברוקולי|כרובית))'),('pizza',r'^פיצה(?!.*בסיס(?!ית))'),('burger',r'^המבורגר|בשר .*המבורגר'),
('cheese-bureka',r'^בורקס.*(?:גבינה|בולגרית)'),('potato-bureka',r'^בורקס'),('malawach',r'^מלאווח'),('falafel',r'פלאפל'),('hummus-spread',r'^(?:סלט )?חומוס(?!.*(?:קמח|יבש|גרגר))(?=.*(?:סלט|טחינה|$))'),
('kebab',r'^קבב'),('meatballs',r'^קציצות (?:בשר|בקר|הודו)|^בשר.*קציצ'),('sausages',r'^נקניקי'),('lasagna',r'^לזניה'),('sushi',r'^סושי'),('mashed-potato',r'פירה'),
('cheesecake',r'^עוגת גבינה'),('chocolate-cake',r'^עוגת שוקולד|^עוגה.*שוקולד'),('yeast-cake',r'^עוגת שמרים'),('sponge-cake',r'^עוגה בחושה|^עוגת דבש'),
('cookies',r'^עוגיות.*שוקולד'),('butter-biscuits',r'^ביסקוויט|^עוגיות'),('croissant',r'^קרואסון'),('muffin',r'^מאפין|^עוגת מאפין'),('pancakes',r'^פנקייק(?!.*תערובת)'),('waffle',r'^וופל'),
('ice-cream',r'^גלידה(?!.*(?:שלגון|סנדוויץ))'),('chicken-soup',r'^מרק (?:עוף|בטעם עוף)(?!.*אבקה)'),('lentil-soup',r'^מרק עדשים(?!.*אבקה)'),('vegetable-soup',r'^מרק ירקות(?!.*אבקה)'),
('quiche',r'^קיש |^פשטיד'),('stuffed-peppers',r'^פלפל(?:ים)? ממולא'),('moussaka',r'^מוסקה'),('pita',r'^פיתה'),('chocolate-spread',r'^ממרח שוקולד'),('fries',r"^צ'יפס|^תפוחי אדמה(?!.*(?:חטיף|תפוצ)).*צ'יפס"),
('jachnun',r"^ג'חנון"),('shawarma',r'^שווארמה'),('sufganiyah',r'^סופגני'),('rugelach',r'^רוגלך'),('tortilla-wrap',r'^(?:טורטיה ממולאת|לאפה ממולאת)'),('sandwich',r'^(?:כריך|סנדוויץ)'),
('green-salad',r'^סלט (?:ירקות|ירוק)'),('cabbage-salad',r'^סלט כרוב'),('potato-salad',r'^סלט תפוח'),('eggplant-salad',r'^סלט חציל'),('tuna-salad',r'^סלט טונה'),('fried-fish',r'^(?:דג|פילה).*מטוגן'),('fish-fillet',r'^(?:דג(?![א-ת])(?!.*(?:טונה|סלמון|אמנון|סרדינ|מעושן|מלוח))|פילה (?:דג|אמנון|בקלה|נסיכ|סול|דניס|לברק))'),
('steak',r'^(?:סטייק|אנטריקוט)'),('beef-stew',r'^(?:תבשיל|גולש|נזיד).*(?:בקר|בשר)|^גולש'),('roast-chicken',r'^עוף(?!.*(?:מרק|סלט))'),('cold-cuts',r'^(?:פסטרמה|נקניק(?!י)|סלמי|קבנוס)'),('crackers',r'^(?:קרקר|קרקרים)'),('pretzels',r'^(?:בייגלה|פרעצל)'),('peanut-puffs',r'^חטיף.*במבה|^חטיף בוטנים'),('snack',r'^(?:חטיף(?!.*(?:אנרגיה|דגנים|חלבון))|ביסלי)'),('wafers',r'^(?:אפיפיות|ופל)'),('halva',r'^חלבה'),('candy',r'^(?:סוכרי|מסטיק|מרשמלו|גומי)'),('ice-pop',r'^(?:ארטיק|שלגון|קרטיב|סורבה)'),('pudding',r'^(?:פודינג|מעדן|מילקי)'),('chocolate-milk',r'^(?:שוקו(?![א-ת])|משקה שוקו|משקה חלב.*שוקו)'),('coffee',r'^(?:קפה|נס קפה|אספרסו|קפוצ)'),('tea',r'^(?:תה(?![א-ת])|חליטת)'),('juice',r'^(?:מיץ|נקטר)'),('wine',r'^יין'),('water',r'^(?:מים|סודה)(?![א-ת])'),('soft-drink',r'^משקה (?:קל|בטעם|מוגז|תוסס)'),
('bread-roll',r'^(?:לחמני|באגט)'),('bagel',r'^בייגל(?![א-ת])'),('granola',r'^(?:דגני בוקר.*)?(?:גרנולה|מוזלי)'),('porridge',r'^(?:דייסה|דיסה)'),('cream-sauce',r'^רוטב.*(?:שמנת|גבינה|בשמל)'),('pasta-sauce',r'^רוטב.*(?:עגבני|פסטה)'),('sauce',r'^רוטב'),('syrup',r'^(?:סירופ|סילאן|מייפל)'),('margarine',r'^מרגרינה'),('labaneh',r'^(?:ל?אבנה|לאבנה|לבנה(?![א-ת]))'),('soft-cheese',r'^גבינ[הת] (?:שמנת|רכה|למריחה)'),('feta-24-fat',r'^גבינ[הת] (?:צפתית|מלוחה|חלומי)'),('hard-cheese',r'^גבינ(?!.*(?:צפתית|בולגרית|לבנה|שמנת|ריקוטה|קממבר|ברי|קוטג|רכה|מלוחה|עזים|למריחה))'),('yogurt-fruit',r'^יוגורט'),('stuffed-leaves',r'^(?:עלי (?:גפן|כרוב) ממולא)'),('kubbeh',r'^קובה'),('majadara',r"^מג'דרה"),('cholent',r"^(?:חמין|צ'ולנט)"),('dumplings',r'^(?:כיסונ|קרפלך|גיוזה)'),('blintzes',r'^(?:בלינצ|חביתית)'),('popcorn',r'^(?:פופקורן)'),('matzah',r'^מצ(?:ה|ות)(?![א-ת])'),('sambusak',r'^סמבוסק'),('rice-vegetables',r'^אורז.*(?:ירקות|תירס|אפונה|גזר)'),('tofu',r'^טופו'),('latkes',r'^(?:לביב)'),('compote',r'^(?:לפתן|קומפוט)'),('fruit-salad',r'^(?:סלט פירות)'),('stir-fry',r'^(?:ירקות מוקפצ)'),('pie',r'^(?:פאי|טארט)'),('energy-bar',r'^(?:חטיף (?:אנרגיה|דגנים|חלבון))'),('spices',r'^(?:תבלין|תבלינים|פלפל שחור|כמון|פפריקה|כורכום|קינמון)'),('dough',r'^(?:בצק)')]

# Plain foods share the picture of the curated food they are
BASICS=[
('plain-yogurt-3',r'^יוגורט(?!.*(?:פרי|שוקולד|וניל|תות|אפרסק|קרם|משקה|קפוא))'),
('cottage-cheese-5',r"^(?:גבינת )?קוטג'"),('white-cheese-5',r'^גבינה לבנה'),('feta-24-fat',r'^(?:גבינה )?(?:בולגרית|פטה)|^גבינת (?:פטה|צאן)'),
('yellow-cheese',r'^גבינ[הת] (?:צהובה|קשה|עמק|גאודה|אדם)'),('mozzarella',r'^(?:גבינת )?מוצרלה'),('parmesan',r'^(?:גבינת )?פרמז'),('ricotta-9-fat',r'^(?:גבינת )?ריקוטה'),
('butter',r'^חמאה(?!.*(?:בוטנים|קקאו|שקדים))'),('whipping-cream-32',r'^שמנת (?:מתוקה|להקצפה)'),('sour-cream-15',r'^שמנת(?!.*(?:צמחי|תחליף))'),('milk-3',r'^חלב(?![א-ת])(?!.*(?:נאקות|בופאלו|עזים|כבשים))(?! (?:סויה|שקדים|אורז|קוקוס|שיבולת|אבקה|מרוכז))(?!.*(?:אבקה|שוקו|מרוכז))'),
('soy-drink-unsweetened',r'^משקה (?:סויה|שקדים|שיבולת)(?!.*(?:וניל|בננה|שוקו))|^חלב (?:סויה|שקדים|שיבולת)'),
('whole-wheat-bread',r'^לחם.*(?:מלא|דגנים)'),('rye-bread',r'^לחם.*שיפון'),('white-bread',r'^לחם (?:לבן|טוסט)'),('standard-dark-bread',r'^לחם(?!.*(?:מצות|קלוי יבש))'),
('pita-bread',r'^פיתה'),('challah',r'^חלה(?!ב)(?![א-ת])'),('baguette',r'^ב[גא]ט(?![א-ת])'),('flour-tortilla',r'^טורטיה(?!.*(?:צ\'יפס|חטיף))'),('rice-cakes',r'^פריכיות'),
('brown-rice-cooked',r'^אורז (?:מלא|חום).*מבושל'),('white-rice-cooked',r'^אורז(?!.*(?:יבש|לא מבושל|קמח|פריכ|חלב))'),
('egg-noodles-cooked',r'^(?:אטריות|איטריות)(?!.*(?:אורז|יבש|לא מבושל))'),('rice-noodles-cooked',r'^(?:אטריות|איטריות) אורז'),('pasta-cooked',r'^(?:פסטה|ספגטי|ספגתי|מקרוני|פנה)(?!.*(?:יבש|לא מבושל|רוטב))'),
('couscous-cooked',r'^(?:קוסקוס|פתיתים)(?!.*(?:יבש|לא מבושל))'),('quinoa-cooked',r'^קינואה(?!.*(?:יבש|לא מבושל|קמח))'),('bulgur-dry',r'^בורגול'),
('oats-dry',r'^(?:שיבולת שועל|קוואקר)(?!.*מבושל)'),('cornflakes',r'^(?:קורנפלקס|פתיתי תירס|דגני בוקר)'),('white-flour',r'^קמח (?!.*מלא)'),('whole-wheat-flour',r'^קמח.*מלא'),
('hard-boiled-egg',r'^ביצה(?!.*(?:אבקה|מטוגנ|חביתה)).*קשה'),('egg-fried-in-olive-oil',r'^(?:ביצה מטוגנת|ביצת עין|חביתה)'),('egg',r'^ביצ(?:ה|ים)(?![א-ת])'),
('chickpeas-cooked',r'^(?:חומוס )?גרגירי חומוס|^חומוס.*גרגיר'),('lentils-cooked',r'^עדשים(?!.*(?:יבש|מרק|סלט))'),('white-beans-dry',r'^שעועית לבנה'),('red-kidney-beans-dry',r'^שעועית אדומה'),('edamame-cooked',r'^אדממה'),
('tomato',r'^עגבני(?:יה|ות)(?!.*(?:רוטב|רסק|ממולא|מרק|מיובש|משומר))'),('cucumber',r'^מלפפון(?!.*(?:חמוץ|כבוש|במלח|בחומץ))'),('red-bell-pepper',r'^(?:פלפל אדום|גמבה)'),('green-bell-pepper',r'^פלפל ירוק'),
('carrot',r'^גזר(?![א-ת])(?!.*(?:עוגת|מיץ| ו))'),('lettuce',r'^חסה'),('white-cabbage',r'^כרוב(?!ית)(?!.*(?:ממולא|ניצנים|סלט|כבוש))'),('broccoli',r'^ברוקולי'),('cauliflower',r'^כרובית'),('zucchini',r'^(?:קישוא|זוקיני)(?!.*ממולא)'),
('eggplant',r'^(?:חציל|חצילים)(?!.*(?:סלט|ממולא|ממרח))'),('spring-onion',r'^בצל ירוק'),('onion',r'^בצל(?![א-ת])(?!.*(?:טבעות|חטיף|אבקת))'),('mushrooms',r'^פטרי'),('spinach',r'^תרד'),('beetroot',r'^סלק'),('corn',r'^תירס(?!.*(?:קמח|חטיף|פתית|שמן|סירופ))'),
('green-peas',r'^אפונה'),('green-beans',r'^שעועית (?:ירוקה|צהובה)'),('potato-boiled',r'^(?:תפוח(?:י)? אדמה|תפו"א)(?!.*(?:צ\'יפס|פירה|אפוי|סלט))'),('potato-baked',r'^תפוח(?:י)? אדמה.*אפוי'),('sweet-potato-baked',r'^בטט(?!.*(?:צ\'יפס|מרק))'),('green-olives',r'^זית(?!.*שמן)'),
('apple',r'^תפוח(?: עץ|ים)?(?![א-ת])(?! אדמה)(?!.*(?:מיץ|רסק|עוגת|מאפה))'),('banana',r'^בננה(?!.*(?:לחם|עוגת|צ\'יפס|מיובש))'),('orange',r'^תפוז(?![א-ת])(?!.*(?:מיץ|נקטר|קליפ))'),('clementine',r'^(?:קלמנטינה|מנדרינה)'),('grapefruit',r'^(?:אשכולית|פומלה)(?!.*מיץ)'),('lemon',r'^לימון(?!.*(?:מיץ|משקה))'),
('pear',r'^אגס(?!.*(?:מיץ|נקטר))'),('peach',r'^אפרסק(?!.*(?:מיץ|נקטר))'),('nectarine',r'^נקטרינה'),('plum',r'^שזיף(?!.*(?:ריבה|מיץ))'),('apricot',r'^משמש(?!.*(?:ריבה|מיץ|נקטר))'),('grapes',r'^ענבים(?!.*מיץ)'),('watermelon',r'^אבטיח(?![א-ת])(?!.*(?:גרעינ|כבוש))'),('melon',r'^מלון(?![א-ת])'),('strawberries',r'^תות(?:ים| שדה)?(?![א-ת])(?!.*ריבה)'),('blueberries',r'^אוכמני'),('mango',r'^מנגו(?!.*(?:מיץ|נקטר))'),('pineapple',r'^אננס(?!.*(?:מיץ|נקטר))'),('kiwi',r'^קיווי'),('pomegranate',r'^רימון(?!.*מיץ)'),('persimmon',r'^אפרסמון'),('avocado',r'^אבוקדו(?!.*(?:שמן|סלט|ממרח))'),
('medjool-date',r'^תמר(?:ים)?(?![א-ת])(?!.*(?:ממרח|סילאן))'),('raisins',r'^צימוק'),('almonds',r'^שקדים?(?![א-ת])(?!.*מרק)'),('walnuts',r'^אגוז(?:י)? מלך'),('cashews',r'^(?:אגוזי )?קשיו'),('pecans',r'^(?:אגוזי )?פקאן'),('hazelnuts',r'^(?:אגוזי )?(?:לוז|אילסר)'),('pistachios',r'^פיסטוק'),('peanuts',r'^בוטנים'),('peanut-butter',r'^חמאת בוטנים'),
('raw-tahini',r'^טחינה'),('flax-seeds',r'^(?:זרעי )?פשתן'),('chia-seeds',r"^(?:זרעי )?צ'יה"),('olive-oil',r'^שמן,? זית'),('sunflower-oil',r'^שמן,? (?:קנולה|סויה|חמניות|תירס|צמחי)'),('mayonnaise',r'^מיונז'),('honey',r'^דבש(?![א-ת])'),('sugar',r'^סוכר(?![א-ת])'),('jam',r'^(?:ריבה|ריבת|קונפיטורה)'),
('dark-chocolate-70',r'^שוקולד מריר'),('milk-chocolate',r'^שוקולד(?!.*(?:ממרח|משקה|סירופ|לבן))'),('ketchup',r'^קטשופ'),('orange-juice',r'^מיץ תפוזים'),('cola-sugar-free-zero',r'^(?:משקה )?קולה.*(?:דיאט|זירו|ללא סוכר)'),('cola',r'^(?:משקה )?קולה'),('beer',r'^בירה(?!.*שמרי)'),
('salmon-baked',r'^(?:דג )?סלמון'),('tilapia-cooked',r'^(?:דג )?(?:אמנון|מושט)'),('tuna-in-water-drained',r'^(?:דג )?טונה.*במים'),('tuna-in-oil-drained',r'^(?:דג )?טונה(?!.*(?:סלט|טרי))'),('sardines-in-oil-drained',r'^(?:דג )?סרדינ'),
('chicken-breast-roasted',r'^(?:חזה עוף|עוף.*חזה)(?!.*(?:שניצל|נקניק|פסטרמה))'),('chicken-thigh-skinless-roasted',r'^(?:ירך|כרע|שוק)(?: של)? עוף|^עוף.*(?:ירך|כרע|שוק)'),('chicken-liver-cooked',r'^כבד'),('turkey-breast-raw',r'^חזה הודו'),('beef-stew',r'^בשר (?:בקר|עגל|כבש).*(?:תבשיל|גולש|ברוטב|מבושל עם)'),('ground-beef-cooked',r'^בשר בקר,? טחון'),('steak',r'^בשר (?:בקר|עגל|כבש)(?!.*(?:טחון|קציצ|המבורגר|קבב|כבד|לשון|טחול|לב(?![א-ת])|מוח|כליות|ריא|קיבה|זנב|שומן גולמי))'),('roast-chicken',r'^(?:בשר )?(?:עוף|תרנגולת)(?!.*(?:טחון|כבד|מרק|סלט|נקניק|שניצל|קבב|לב(?![א-ת])|קורקבן|נאגטס|עור,))'),
('ground-beef-cooked',r'^(?:בשר )?(?:בקר )?טחון(?!.*(?:צמחוני|טבעול|מן הצומח))|^בשר בקר טחון'),
]
PICTURE_DIR='/home/claude/smartlift/frontend/public/assets/foods-1/'
def picture_of(he):
    # The dishes first: "a salad of tomatoes" is not a tomato
    for name,pattern in PICTURES+BASICS:
        if re.search(pattern,he) and os.path.exists(PICTURE_DIR+name+'.webp'): return name

groups={}
for r in R:
    name=r['shmmitzrach'].strip()
    if r['Code'] in used or SKIP.search(name): continue
    v=values(r)
    if v is None: continue
    he,brands=clean(name)
    if not he or ' '.join(key_of(he)) in have or ' '.join(key_of(name)) in have: continue
    groups.setdefault(' '.join(key_of(he)),[]).append((r,v,he,brands,name))

out=[];taken={o['name_en'] for o in CURATED};wide=[]
def split(rows):
    k=[v['kcal'] for _,v,*_ in rows]
    # Very different energy under one name means different foods: each keeps its full name
    return [[x] for x in rows] if max(k)-min(k)>max(60,.3*statistics.median(k)) else [rows]
parts=[part for g in groups.values() for part in split(g)]
# A cleaned name is used only when one line has it, and a single brand product keeps its full name
times=collections.Counter(' '.join(key_of(p[0][2])) for p in parts)
for rows in parts:
    mid=statistics.median(v['kcal'] for _,v,*_ in rows)
    r,v,he,brands,full=min(rows,key=lambda x:(abs(x[1]['kcal']-mid),len(x[4]),int(x[0]['Code'])))
    plain=times[' '.join(key_of(he))]==1 and (len(rows)>1 or not brands)
    name_he=he if plain else full
    en=(r['english_name'] or '').strip() or name_he
    if en in taken: en=f"{en} ({r['Code']})"
    taken.add(en)
    have_words=set(key_of(name_he));aliases=[]
    for _,_,_,bs,_ in rows:
        for w in ' '.join(bs).split():
            w=re.sub(r'["\'’׳״`,()]','',w)
            if w and w not in have_words and w not in aliases: aliases.append(w)
    pic=picture_of(he)
    out.append(dict(key=f"moh-{r['Code']}",name_he=name_he,name_en=en,group='moh',**v,units=units(U.get(r['Code'],{})),aliases_he=aliases,picture=pic,source='moh:'+r['Code']))
# A longer name of the same food with about the same values is one line: the short name stays
def words(o): return frozenset(re.sub(r'["\'’׳״`,()/]',' ',o['name_he']).split())
def near(a,b): return abs(a['kcal']-b['kcal'])<=max(.08*a['kcal'],8) and all(abs(a[x]-b[x])<=2.5 for x in('protein_g','carbs_g','fat_g'))
kept=[];by=collections.defaultdict(list)
for o in sorted(out,key=lambda o:(len(words(o)),len(o['name_he']),o['name_he'])):
    first=o['name_he'].split()[0].strip(',')
    same=next((p for p in by[first] if words(p)<=words(o) and near(p,o)),None)
    if same:
        same['aliases_he']+=[w for w in o['aliases_he'] if w not in same['aliases_he']]
    else: by[first].append(o);kept.append(o)
print('same food under a longer name',len(out)-len(kept));out=kept
# What people here eat often comes first in the search, then short names before their long variants
POPULAR=['שניצל','פיצה','המבורגר','שווארמה','פלאפל','חומוס','טחינה','פיתה','לחם','לחמני','חלה','בגט','אורז','פסטה','ספגטי','פתיתים','קוסקוס','תפוח(?:י)? אדמה|פירה|צ\'יפס','ביצ|חביתה|שקשוקה','חזה עוף|עוף','קבב','קציצ','נקניקי','טונה','סלמון','גבינ|קוטג','חלב','יוגורט','מעדן','שוקולד','עוג','בורקס|מלאווח|ג\'חנון','קרואסון|מאפה|מאפין','גלידה','במבה|ביסלי|חטיף','קפה','מיץ','בירה|יין','מרק','סלט','סושי','לזניה','קוסקוס','קורנפלקס|גרנולה|דגני','אגוז|שקד','דבש|ריבה','ממרח','רוטב|קטשופ|מיונז']
POPULAR=[re.compile(rf'^(?:{p})') for p in POPULAR]
def rank(o): return next((i for i,p in enumerate(POPULAR) if p.search(o['name_he'])),len(POPULAR))
# Short names first: the plain dish before its long variants
SPECIAL=re.compile(r'מן הצומח|טבעול|תרד|ברוקולי|תירס|ללא גלוטן|ללא גבינה|דיאט|צמחי|תחליף')
out.sort(key=lambda o:(bool(SPECIAL.search(o['name_he']+' '+' '.join(o['aliases_he']))),rank(o),o['picture'] is None,len(o['name_he'].split()),len(o['name_he']),o['name_he']))
for o in CURATED: o['picture']=o['key']
names=collections.Counter(o['name_he'] for o in CURATED+out);assert max(names.values())==1,names.most_common(3)
open(PATH,'w',encoding='utf-8').write('[\n'+',\n'.join('  '+json.dumps(o,ensure_ascii=False) for o in CURATED+out)+'\n]\n')
print('curated',len(CURATED),'added',len(out),'with picture',sum(1 for o in out if o['picture']),'merged rows',sum(len(g) for g in groups.values()))
for w in ('שניצל','פיצה','עוגת','בשר','סלט','שוקולד','יוגורט','במבה','שווארמה','חומוס','גבינ'): print(w,[o['name_he'] for o in out if o['name_he'].startswith(w)][:7])
