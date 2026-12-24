import json,re
FOODS='/home/claude/smartlift/backend/data/foods.json'
foods=json.load(open(FOODS))
# nobody writes these down as something they ate
RULES={
 'dried/powder':r'מיובש|(^|[ ,(])אבקת|(^|[ ,(])אבקה|מאבקה|להכנה|תרכיז|מרוכז',
 'margarine':r'מרגרינה',
 'raw':r'לא מבושל|לא אפוי|לפני בישול|(^|[ ,])נא([ ,]|$)|(^|[ ,])נאה|יבש(ה|ים|ות)?([ ,]|$)',
 'frozen':r'קפוא|מופשר',
 'baby':r'תינוק|מטרנה|סימילאק|גרבר|מחית פרי|פעוט',
 'supplement':r'תוסף|תחליף סוכר|ממתיק|וואט|תבלין|תבלינים|שמרים|אבקת אפיה',
 'salt/skin':r'עם מלח|ללא מלח|בלי מלח|ללא תוספת מלח|עם קליפה|בלי קליפה|ללא קליפה|עם עצם|ללא עצם',
 'dough':r'^בצק',
}
def why(n):
    return next((k for k,r in RULES.items() if re.search(r,n)),None)
