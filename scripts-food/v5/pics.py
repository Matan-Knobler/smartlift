import json,re,collections,os
from prompts import P,P2,P3
EX={f[:-5] for f in os.listdir('/home/claude/smartlift/frontend/public/assets/foods-1')}
from atlas import A,Q,ALT
Q=[(n,re.compile(p)) for n,p in Q]
NEW=set(P)|set(P2)|set(P3)|set(A)
# First match wins, so the dish comes before what is in it
M=[
('cocoa-powder',r'^אבקת (?:קפה|אייס|קקאו)'),('turnip',r'^פטרוזיליה.*שורש'),('white-beans-dry',r'^שעועית מבושלת'),('dark-chocolate-70',r'^חרובים'),('crab',r'^טבעות פילה מדומה'),('omelette',r'^$'),('white-powder',r'^חלב אבקה'),('soft-cheese',r'^גבינה לבנה ובולגרית'),
('soup-powder',r'^אבקת מרק|^מרק .*, אבקה|^ציר .*מרוכז'),('noodle-soup',r'^ציר|^מרק (?:עוף|בטעם עוף|זך|בשר צלול)'),
('kubbeh-soup',r'^קובה.*(?:למרק|חמוסטה)|^מרק.*לקובה'),('beet-soup',r'^מרק.*(?:סלק|בורשט)|^חמיצת סלק'),('tomato-soup',r'^מרק (?:עגבניות|גספצ)'),('onion-soup',r'^מרק בצל'),
('orange-soup',r'^מרק (?:בטטה|דלעת|כתום|גזר)|^ירקות מרק כתום'),('green-soup',r'^מרק (?:אפונה|ברוקולי|אספרגוס|כרישה)|^מלוחיה'),('corn-soup',r'^מרק תירס'),
('bean-soup',r'^מרק (?:שעועית|חרירה|גריסים|מינסטרונ)|^מרק בשר'),('creamy-soup',r'^מרק (?:פטריות|כרובית|תפוחי אדמה|סולת)'),('fish-soup',r'^$'),('chicken-soup',r'^מרק הודו'),('vegetable-soup',r'^מרק'),
('matzah-balls',r'קניידלך|קמח מצה'),
('beet-salad',r'^סלט סלק'),('cooked-carrot-salad',r'^סלט גזר מרוקאי'),('carrot-salad',r'^סלט גזר'),('egg-salad',r'^סלט ביצים'),('guacamole',r'^סלט אבוקדו'),('tabbouleh',r'^סלט טבולה|^פריקה'),
('tahini-dip',r'^טחינה|^סלט טחינה'),('matbucha',r'^מטבוחה|^סלט (?:טורקי|תורכי|עגבניות)|^פלפלים מבושלים|צ\'טני|^רוטב סלסה'),('greek-salad',r'^סלט (?:יווני|ניסואז|פסטה)'),('mushroom-salad',r'^סלט פטריות'),
('corn-salad',r'^סלט תירס|^סלט אפונה'),('cucumber-salad',r'^סלט מלפפונים'),('caesar-salad',r'^סלט קיסר|^סלט.*עוף'),('leafy-greens',r'^סלט (?:עלים|חסה|ירוק|וולדורף)|^גרגיר|^רשאד|^עולש|^ירק בר|^חמציץ|^חוביזה|^עכוב'),
('roasted-peppers',r'^סלט פלפלים|^פלפל.*(?:מטוגן|כבוש)|^פלפל חריף, מבושל'),('fava-beans',r'^סלט פול|^פול (?!.*טרי)|^פול$|^תורמוס|^אילווט'),('bean-sauce',r'^סלט שעועית|^שעועית.*רסק|^סלט פול'),
('fish-roe',r'^ביצי דגים'),('white-dip',r'^איקרא|^רוטב (?:יוגורט|קיסר|שום|לעוף)|^ממרח (?:על בסיס סיוה|מיוקל|על בסיס סויה)|^רוטב חזרת|^רוטב טרטר'),('harissa',r'^אריסה|^סחוג אדום'),('smoked-fish',r'^סלט דג סלמון|^דג .*(?:מעושן|מיובש)|^ממרח דג סלמון'),
('tuna-salad',r'^סלט הרינג|^מוס טונה|^ממרח טונה'),('turnip',r'^סלט לפת|^לפת|^חזרת.*שורש'),('fennel',r'^סלט שומר|^שומר'),('celery',r'^סלט סלרי|^סלרי|^חמיצה'),('artichoke',r'^סלט ארטישוק|^ארטישוק(?!.*ירושלמי)'),('ginger',r'^ארטישוק ירושלמי|^זנגוויל'),('stir-fry',r'^סלט קישואים'),
('stuffed-tomatoes',r'^עגבניות במילוי'),('stuffed-zucchini',r'^קישואים ממולאים'),('stuffed-eggplant',r'^חצילים ממולאים'),('cabbage-rolls',r'^כרוב ממולא'),('stuffed-leaves',r'^עלי גפן'),
('chocolate-wafer',r'^ופל.*(?:מצופה|ציפוי)|KITKAT|^כיף כף|^פסק זמן|TWIX|^חטיף מתוק, (?:רבע|שוקוביס|ופל)|^טורטית|BUENO|אגואיסט|טויסט'),('wafer-rolls',r'^ופל.*גליל'),('waf',r'^$'),('ice-cream-cone',r'^גביע ופל'),
('sorbet',r'^סורבה'),('ice-cream-sandwich',r'^גלידה אישית'),('sorbet',r'שרבט(?!.*שלגון)|סורבה'),('ice-cream-bar',r'^שלגון'),('popsicle',r'^קרחון'),('ice-cream',r'^גליד'),('krembo',r'^קרמבו(?!לה)'),
('wafers',r'^ופל'),
('marzipan',r'מרציפן(?!.*שוקולד)|^חטיף מתוק, נוגט פשוט|^חטיף מתוק, פונדן'),('white-chocolate',r'שוקולד לבן'),('chocolate-nuts',r'^אגוזים.*ציפוי|^אגוזים/|^פולי קפה|^חטיף מתוק, קליק'),
('matzah',r'^מצ(?!ה בריי)|^מצה(?! בריי)'),('omelette',r'^מצה בריי|^חביתת'),
('corn-snack',r'^ביסלי|^אפרופו|^חטיף (?:מלוח|מקמח|תירס|פתיתי|חומוס|אורז)|^חטיפי תירס'),('potato-chips',r"^צ'יפס תפוחי|^פרינגלס|^תפוצ'|^חטיף (?:צ'יפס|תפוחי)|^תפוחי אדמה, חטיף"),
('energy-bar',r'^חטיף (?:גרנולה|אנרגיה|שומשום|עתיר)'),('candy',r'^חטיף לדר|^ממתק|^רחת לוקום$'),('turkish-delight',r'^רחת'),
('chocolate-bar-snack',r'^סניקרס|^מרס|^חטיף'),('veggie-patties',r'^חטיפי|^קציצות (?:ירק|תרד|כרישה|קישוא|עדשים|טופו)'),('fish-patties',r'^קציצות (?:דג|טונה)'),
('veggie-schnitzel',r'^שניצל (?:תירס|מן הצומח|תרד|ברוקולי|ירקות|עוף ותירס)'),('nuggets',r"^נאגטס|מקנאגטס"),('fried-fish',r'^שניצל (?:דג|סלמון)'),('schnitzel',r'^שניצל'),
('veggie-patties',r'^טחון צמחוני|^חזה בגריל, מן'),
# Meat
('chicken-liver-cooked',r'כבד, מבושל|^בשר.*כבד'),('brown-spread',r'^ממרח (?:כבד|אנשובי|תמצית)'),('smoked-fish',r'^$'),
('raw-red-meat',r'^לשון.*לא מבושלת'),('cold-cuts',r'^בשר הודו, (?:חזה מעושן|מעושן|מעובד)|^בשר הודו, חזה, אפוי|פרושוטו|שינקן|^סייטן|^בשר אווז, חזה|מעושן או מומלח|^לשון'),
('shawarma',r'שווארמה|^מעורב ירושלמי'),('skewers',r'שיפוד'),('chicken-wings',r'כנף(?!.*לא מבושל)'),('raw-chicken',r'^בשר עוף.*לא מבושל|^בשר (?:הודו).*(?:ירך|רגל|כנף).*לא מבושל|שוק וירך, ללא עור, ללא עצם$'),('turkey-breast-raw',r'^בשר הודו.*לא מבושל(?!.*טחון)'),
('ground-beef-about-20-fat-raw',r'^בשר.*טחון.*(?:לא מבושל|100%)'),('ground-beef-cooked',r'^בשר.*טחון'),('stir-fry',r'^בשר הודו.*(?:מוקפץ|ירקות|גזר)'),('beef-stew',r'^בשר הודו.*(?:רסק|בצל|אורז)|ריאות|טחול|לב, מא|לב, מב|גרון|^כליה|^מוח|^מוח|^וואט|^אליצ.ה (?:בקר|עוף)|^ג.ינפיל|^בשר שליו'),
('roast-turkey',r'^בשר הודו'),('raw-red-meat',r'^בשר.*(?:לא מבושל|כבוש במלח)|^אווז.*לא מבושל|^לשון.*לא'),('roast-duck',r'^בשר (?:ברווז|אווז)|^אווז'),('pork-chop',r'^בשר חזיר'),('roast-chicken',r'^בשר (?:עוף|יונה)'),('steak',r'^בשר'),
('sausages',r'^שוקרוט'),('jelly',r'^רגל קרושה'),
('shrimp',r'^שרימפס'),('calamari',r'^דיונון'),('mussels',r'^מולים|^צדפות'),('crab',r'^סרטן|^לובסטר'),('octopus',r'^תמנון'),('fish-fillet',r'^דג'),
('meatballs',r'^כופתאות בשר'),('kubbeh',r'^קובה'),('dumplings',r'^כופתאות'),
('couscous-stew',r"^מוג'רביה"),('maklouba',r'^מקלובה'),('kugel',r'^קוגל'),('sandwich',r'^פריקסה'),('cigars',r'^סיגרים|^פסטלים'),('egg-rolls',r'^אגרול'),('sambusak',r'^סמבוסק|^פתירה'),('cheese-bureka',r'^בורקיטס|^מאפה בצק|^עוגה מאפה גבינה'),('flat-pie',r'^לחמה|^מסחאן'),('taco',r'^טקו'),
('injera',r"^אינג'רה|^לחוח"),('pancakes',r'^פנקייק|^מופלטה|^עמיזה'),('challah',r'^קובנה|^דאבו'),('pizza',r'^פיצה'),
('tomato-paste',r'^רסק עגבניות|^עגבניות מרוסקות|^אבקת עגבניות'),('sun-dried-tomatoes',r'^עגבניות.*מיובש'),('beef-stew',r'^גומן'),
# Grains
('polenta',r'^ממליגה|^פולנטה'),('porridge',r'^דייס(?!.*(?:אבקה))|^עמילן תירס עם חלב'),('white-powder',r"^דייסת|^סולת|^עמילן|^קמח/|^אבקת אפיה|^ג'לטין|^רויאל|^חלבון סויה|^גלוטן|^סיבים|^מי גבינה.*אבקה|^מלבין|^אבקת חלב,|^פנקייק תערובת|^תחליף סוכר|^תוסף|^סחלב, אבקה"),
('protein-powder',r'^אבקת חלבון|^חלבון|^סויה חלבון (?:סויה|צמחי)|^תוסף חלבון'),('oats-dry',r'^שיבולת.*לא'),('porridge',r'^שיבולת'),('gnocchi',r'^ניוקי'),('ptitim',r'^פתיתים'),('couscous-cooked',r'^קוסקוס.*(?:מוכן)'),('couscous-dry',r'^קוסקוס'),
('barley',r'^גריסי'),('wheat-berries',r'^חיטה|^נבט חיטה|^נבטי חיטה'),('buckwheat-dry',r'^כוסמת'),('small-grains',r'^דוחן|^ירבוז|^טפיוקה גרג|^חילבה'),('pudding',r'^פודינג|^מוס שוקולד|^מלבי|^קרם בוואריה|^סחלב|^טפיוקה|^מעדן'),('white-rice-dry',r'^אורז.*לא מבושל'),('rice-noodles-cooked',r'^אטריות (?:שעועית)'),('pasta-dry',r'^אטריות|^פסטה'),('pasta-sauce',r'^ספגטי'),
('breadcrumbs',r'^פירורי'),('croutons',r'^קרוטונים'),('soup-pearls',r'^שקדי מרק'),('rusks',r'^צנימים'),('rice-cakes',r'^פריכונים'),
('chocolate-wafer',r'^$'),
# Vegetables
('cooked-carrot-salad',r'^גזר (?:מז)'),('carrot',r'^גזר'),('fries',r'^מקלוני גזר'),('corn',r'^מקלוני תירס'),('onion-rings',r'^טבעות בצל'),('ratatouille',r'^רטטוי|^ירקות מבושלים ברוטב|^במיה.*(?:רוטב|רסק)|^דלעת.*רסק|^ירקות מבושלים אתיו|^אליצ.ה (?:ירקות|אפונה)'),
('roasted-vegetables',r'^ירקות (?:בגריל|בתנור|טמפורה)'),('peas-carrots',r'^אפונה, גזר|^ירקות (?:לקט מעורב|לקט, אפונה)'),('stir-fry',r'^ירקות.*(?:להקפצה|פטריות|סיני)|^נבטים מוקפצים'),('steamed-vegetables',r'^ירקות'),
('okra',r'^במיה'),('pumpkin',r'^דל(?:עת|ורית)'),('asparagus',r'^אספרגוס'),('kohlrabi',r'^קולרבי'),('radish',r'^צנו(?!בר)'),('leek',r'^כריש'),('garlic',r'^שום'),('mint',r'^נענע|^בזיליקום'),('herbs',r'^פטרוזיליה(?!.*שורש)|^כוסברה|^שמיר|^טימין|^עירית'),('turnip',r'^פטרוזיליה שורש'),('spinach',r'^עלי סלק'),('stuffed-leaves',r'^עלי גפן'),
('brussels-sprouts',r'^כרוב ניצנ'),('red-cabbage',r'^כרוב אדום'),('cabbage-salad',r'^כרוב.*כבוש'),('hot-pepper',r'^פלפל חריף'),('green-bell-pepper',r'^פלפל'),('pickles',r'^מלפפון.*כבוש'),('mixed-pickles',r'^חמוצים|^עמבה'),('sprouts',r'^נבט'),('hearts-of-palm',r'^לבבות|^נצרי|^ערמוני מים'),('nori',r'^אצות'),('chestnuts',r'^ערמונים'),('capers',r'^צלפים'),
('mung-beans',r'^שעועית (?:מש)'),('black-beans',r'^שעועית שחורה'),('red-kidney-beans-dry',r'^שעועית (?:כל|לוביה, לא)'),('white-beans-dry',r'^שעועית (?:לימה|לוביה|מבוש)'),('soy-chunks',r'^סויה.*(?:פתיתים|שבבים|צמחי)'),('edamame-cooked',r'^סויה.*ירוק|^פול טרי'),('soybeans',r'^סויה|^נאטו'),('tempeh',r'^טמפה'),('lentils-cooked',r'^עדשים'),
# Fruit and nuts
('watermelon',r'^אבטיח'),('candied-peel',r'^קליפות|^תפוז קליפה'),('candied-peel',r'^תפוז.*קליפה'),('canned-fruit',r'^(?:אפרסק|משמש|אגס|אננס|תפוז|אשכוליות|פירות קוקטייל|קוקטייל פירות)|^שזיף'),('apple-sauce',r'^רסק תפוחים|^תפוח'),('dried-figs',r'^תאנה מיובשת|^תאנה, מיובשת'),('figs',r'^תאנה'),('cherries',r'^דובדבנים'),('blackberries',r'^פטל שחור'),('raspberries',r'^פטל|^פירות יער'),('currants',r'^דומדמניות'),
('papaya',r'^פאפיה'),('lychee',r"^ליצ'י"),('guava',r"^גויאבה|^פיג'ויה"),('quince',r'^חבוש'),('passion-fruit',r'^פסיפלורה'),('loquat',r'^שסק'),('star-fruit',r'^קרמבולה'),('prickly-pear',r'^סברס'),('custard-apple',r'^אנונה'),('shredded-coconut',r'^קוקוס פתיתים'),('coconut',r'^קוקוס|^מי קוקוס|^חלב קוקוס'),('lime',r'^ליים'),('rhubarb',r'^ריבס'),('dried-cranberries',r'^חמוציות'),('dried-fruit',r'^פירות יבשים'),('fruit-salad',r'^פירות'),
('pistachios',r'^אגוז פיסטוק'),('brazil-nuts',r'^אגוזי ברזיל'),('hazelnuts',r'^אגוזי מקדמיה'),('mixed-nuts',r'^אגוזים'),('pumpkin-seeds',r'^גרעיני (?:דלעת|אבטיח)'),('peanut-butter',r'^גרעיני חמניות טחונים'),('sunflower-seeds',r'^גרעיני חמניות'),('sesame-seeds',r'^גרעיני שומשום|^שומשום'),('poppy-seeds',r'^פרג'),('pine-nuts',r'^צנוברים'),
# Sweets
('hamantaschen',r'^אוזני המן'),('baklava',r'^בקלאווה|^בורמה|^הריסה'),('knafeh',r'^כנאפה'),('whipped-cream',r'^קצפת'),('cream-puffs',r'^פחזניות'),('strudel',r'^שטרודל|^עוגת תפוחי עץ'),('creme-brulee',r'^קרם ברולה'),('chocolate-balls',r'^כדורי שוקולד'),('fried-cheese',r'^כדורי גבינה|^גבינת עזים מטוגנת'),('chocolate-cake',r'^סופלה'),
('chocolate-spread',r'^ציפוי שוקולד|^ממרח (?:אגוזי לוז|על בסיס (?:גבינה|חלב)|נוגט|חרובים)|^ציפוי'),('marzipan',r'^ציפוי שקדים'),('brownie',r'בראוניס'),('crumble-cake',r'קראמבל|פירורים'),('carrot-cake',r'^עוגת (?:גזר|אגוזים)'),('napoleon-cake',r'^עוגת קרם שניט|^עלי מאפה'),('chocolate-layer-cake',r'^עוגת.*(?:שוקולד|שחור)'),('layer-cake',r'^עוגת.*(?:קצפת|פודינג|וניל)'),('cheesecake',r'^$'),('sponge-cake',r'^עוג'),
('lollipop',r'^לקקן'),('licorice',r'^לקריץ'),('jelly',r"^ג'לי|^פודינג ג'לי"),('halva',r'^ממרח חלבה'),('compote',r'^חרוסת'),('medjool-date',r'^ממרח תמרים'),('caramel-spread',r'^ממרח (?:קרמל|ריבת)'),('butter',r'^ממרח חמאה|^חמאת שום'),('margarine',r'^ממרח סנדויץ'),('coconut-oil',r'^חמאת קקאו|^שמן קוקוס'),('raw-tahini',r'^חמאת שומשום'),
# Drinks
('lemonade',r'לימונדה|^משקה לימון'),('milkshake',r'^מילקשייק|מילקשייק|^משקה חלב בטעם|^פירות סקוויז|^משקה יוגורט'),('iced-coffee',r'^משקה חלב.*קפה|^אייס קפה'),('energy-drink',r'^משקה (?:אנרגיה|איזוטוני|עתיר)'),('soy-milk',r'^משקה (?:סויה|אגוזי|אורז|שקדים|שיבולת)'),('beer',r'^משקה מאלט'),('wine',r'^משקה אלכוהולי|^יין'),('water',r'^משקה תחליף'),('juice',r'^משקה'),
('whiskey',r'^ברנדי|^ויסקי|^רום$'),('clear-drink',r"^וודקה|^כהל|^ג'ין$"),('cream-liqueur',r'^ליקר עם'),('cocktail',r"^ליקר|^ג'ין|^רום|^מרגריטה|^מרטיני|^קוקטייל|^פינה|^פונצ"),
('cocoa-powder',r'^קקאו'),
# Dairy
('labaneh',r'^לבן'),('yogurt-fruit',r'^לבן בטעם'),('camembert',r'קממבר|^גבינת ברי'),('goat-cheese',r'^גבינת עזים'),('soft-cheese',r'^גבינה לבנה'),('milk-3',r'^חלב (?!קוקוס)|^מי גבינה|^תחליף שמנת'),
# Sauces and the rest
('soy-sauce',r'^רוטב (?:סויה|טריאקי)'),('chili-sauce',r"^רוטב (?:צ'ילי|חמוץ|טבסקו|נוסח)"),('mustard',r'^חרדל|^רוטב (?:דבש|חרדל)'),('green-spread',r'^סחוג'),('pesto',r'^רוטב פסטו'),('bbq-sauce',r'^רוטב ברביקיו|^מולסה|^ממרח תמצית'),('pink-sauce',r'^רוטב אלף'),('salad-dressing',r'^רוטב ויניגרט'),('mushroom-sauce',r'^רוטב פטריות'),('sauce',r'^רוטב בולונז'),('beet-soup',r'^רוטב לקובה'),('noodle-soup',r'^רוטב מיסו'),('peanut-butter',r'^מיסו'),
('olive-spread',r'^ממרח זיתים'),('green-spread',r'^ממרח וואסבי'),('white-dip',r'^חזרת'),('honey',r'^מזון מלכות'),('honey',r'^אבקת פולן'),('salt',r'^מלח$'),('yeast',r'^שמרים'),('fat',r'^שומן'),('spices',r'^זעתר|^תבל'),('olive-oil',r'^שמן (?:אבוקדו|אגוזי|זרעי|פשתן|בתרסיס)'),('sunflower-oil',r'^שמן'),('sweetener',r'^ממתיק.*טבליות'),('syrup',r'^ממתיק.*נוזל'),('white-powder',r'^ממתיק'),
]
R=[(n,re.compile(p)) for n,p in M]
def pick(n):
    # The first word may have a comma after it
    m=re.sub(r'^(\S+),',r'\1',n)
    return next((k for k,p in R if p.search(n) or p.search(m)),None)
if __name__=='__main__':
    r=json.load(open('applied.json'))
    bad=({k for k,_ in M}|{k for k,_ in Q})-EX-NEW; print('unknown picture names',bad)
    left=[]
    for o in r:
        if o['group']!='moh': continue
        n=o['name_he']; m=re.sub(r'^(\S+),',r'\1',n)
        k=next((k for k,p in Q if p.search(n) or p.search(m)),None)
        if k: o['picture']=k; o['fresh']=1; continue
        if re.search(r"^נאגטס|נאגטס|כוכבי עוף|צ'יקן סלקט",o['name_he']): o['picture']='nuggets'
        if re.search(r'^שניצל (?:דג|סלמון)',o['name_he']): o['picture']='fried-fish'
        if re.search(r'^בשר (?:עוף|הודו).*כנ(?:ף|פיים)(?!.*לא מבושל)',o['name_he']): o['picture']='chicken-wings'
        if re.search(r'^בשר .*(?:שיפוד|שישליק)',o['name_he']): o['picture']='skewers'
        if re.search(r'^דג.*(?:מעושן|מעושנים|בעישון|בעשון)',o['name_he']): o['picture']='smoked-fish'
        if re.search(r'^(?:סורבה|גלידה, שלגון שרבט)',o['name_he']): o['picture']='sorbet'
        if o['name_he'].startswith('אייס קפה'): o['picture']='iced-coffee'
        if o['name_he'].startswith('אבקת'): o['picture']=None
        if re.search(r'^גלידה.*(?:טילון|קורנטו|חטיף)',o['name_he']): o['picture']='ice-cream-bar'
        if o['picture']: continue
        k=pick(o['name_he'])
        if k: o['picture']=k; o['fresh']=1
        else: left.append(o['name_he'])
    print('left',len(left)); print(' ; '.join(left))
    g=collections.defaultdict(list)
    for o in r:
        if o.get('fresh'): g[o['picture']].append(o['name_he'][:44])
    for k in sorted(g): print(f"{'*' if k in NEW else ' '}{k}: "+' ; '.join(g[k]))
    print('new pictures not used',sorted(NEW-set(g)))
    for o in r: o['picture']=ALT.get(o['picture'],o['picture'])
    used={o['picture'] for o in r}; gen=sorted((used&(set(P)|set(P2)|set(P3)))-set(A)); json.dump(gen,open('togen.json','w')); json.dump(sorted(used&set(A)),open('toatlas.json','w')); print('to draw',len(gen),'from atlas',len(used&set(A)))
    json.dump(r,open('pictured.json','w'),ensure_ascii=False)
