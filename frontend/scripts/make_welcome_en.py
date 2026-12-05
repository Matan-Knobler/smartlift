# Builds public/welcome/en/index.html from the Hebrew page: same markup, English words, left to right.
# Run after changing the Hebrew page: python scripts/make_welcome_en.py public/welcome/index.html public/welcome/en/index.html
import re, sys
src, dst = sys.argv[1], sys.argv[2]
s = open(src, encoding="utf-8").read()
T = {
"יומן אימוני כוח למתאמנים בחדר כושר": "Strength training log for gym-goers",
"אפליקציה חינמית בדפדפן של הטלפון לרישום סטים, עם 876 תרגילים, טיימר מנוחה ושיאים שמזוהים לבד.": "A free app in your phone's browser for logging sets, with 876 exercises, a rest timer and records it spots by itself.",
"רושמים משקל וחזרות בשתי לחיצות. חינם, בעברית ובאנגלית.": "Log weight and reps in two taps. Free, in English and Hebrew.",
"דילוג לתוכן": "Skip to content", "ראשי": "Main", "תפריט": "Menu",
"מתאמן מרים משקל בחדר כושר": "A man lifting a barbell in a gym",
"רושמים משקל וחזרות בשתי לחיצות. SmartLift סופר זמן ונפח, מזהה שיאים ומסמן את ימי האימון בשבוע. 876 תרגילים, בחינם.": "Log weight and reps in two taps. SmartLift counts time and volume, spots records and marks your training days in the week. 876 exercises, free.",
"ראה איך נרשם סט": "See how a set is logged",
"עצור את הסרטון": "Pause the film", "הפעל את הסרטון": "Play the film", "אימון כוח בחדר כושר": "Strength training in the gym",
"האימון של היום במסך אחד": "Today's workout on one screen",
"בצד התרגילים שעשית היום. בתרגיל הפתוח: הסטים, הסט הבא כבר ממולא, וטיימר מנוחה שמתחיל לבד אחרי כל סט.": "On the side, the exercises you did today. In the open one: your sets, the next set already filled in, and a rest timer that starts by itself after every set.",
"ראה את התרגילים": "See the exercises",
"מסך האימון: רשימת תרגילי היום, ובתרגיל הפתוח שלושה סטים, שיא חדש של 95 ק״ג וטיימר מנוחה": "The workout screen: today's exercises, and in the open one three sets, a new 95 kg record and a rest timer",
"יום רגליים": "Legs day", "שבת, 32 דקות": "Saturday, 32 minutes",
"יום רביעי, עד": "Wednesday, up to", "יום שני, עד": "Monday, up to", "יום שני, 4 סטים": "Monday, 4 sets",
"סטים, עד": "sets, up to", "השבוע": "This week", "הושלם": "Done", "עכשיו": "Now",
"בפעם הקודמת, יום שבת שעבר": "Last time, last Saturday", "השיא הקודם בתרגיל": "Previous record in this exercise",
"איך נרשם סט בחדר הכושר": "How a set is logged at the gym",
"בוחרים תרגיל לפי אזור": "Pick an exercise by area",
"תשעה אזורים עם תמונה אמיתית, או חיפוש לפי שם. לכל תרגיל תמונה של תחילת התנועה וסופה.": "Nine areas with a real photo, or search by name. Each exercise shows the start and the end of the movement.",
"מסך בחירת תרגיל: אזורי רגליים, חזה, גב, כתפיים, יד קדמית ויד אחורית": "The exercise picker: legs, chest, back, shoulders, biceps and triceps",
"מוסיפים משקל וחזרות": "Add weight and reps",
"הערכים של הסט הקודם כבר שם. משנים בפלוס ובמינוס, לוחצים הוסף סט, וטיימר המנוחה מתחיל.": "Your last set's numbers are already there. Change them with plus and minus, tap Add set, and the rest timer starts.",
"הוספת סט: 95 קילוגרם, 5 חזרות, וטיימר מנוחה של דקה ושתים עשרה שניות": "Adding a set: 95 kilograms, 5 reps, and a rest timer at one minute twelve",
"השיא מסומן לבד": "Records are marked for you",
"סט שעובר את הכי כבד שעשית בתרגיל מסומן כשיא, והשיא האחרון מתעדכן בראש המסך.": "A set heavier than your best in that exercise is marked as a record, and the latest record shows at the top of the screen.",
"שלושה סטים, השלישי מסומן כשיא חדש של 95 קילוגרם": "Three sets, the third marked as a new 95 kilogram record",
"שיא אחרון, Romanian Deadlift": "Latest record, Romanian Deadlift",
"876 תרגילים עם תמונות": "876 exercises with photos",
"כל תרגיל מגיע עם אזור, ציוד, השרירים שעובדים ותמונה של תחילת התנועה וסופה. השמות עדיין באנגלית, והנפוצים מתורגמים בקרוב.": "Every exercise comes with its area, equipment, the muscles it works and photos of the start and end of the movement. Names are in English; Hebrew names for the common ones are coming.",
"ראה איך בוחרים תרגיל": "See how to pick an exercise",
"כרטיסי האזורים במסך בחירת התרגיל, עם מספר התרגילים בכל אזור": "The area cards in the exercise picker, with the number of exercises in each",
"בתוך רגליים": "within legs",
"תרגילים במאגר": "exercises in the library", "אזורים בבחירת תרגיל": "areas in the picker",
"שפות, עברית ואנגלית": "languages, English and Hebrew", "בלי מנוי ובלי פרסומות": "no subscription, no ads",
"מאמן בתוך האפליקציה. ": "A coach inside the app. ",
"בקרוב, ורק אחרי שהמתאמן מאשר.": "Coming soon, and only after the trainee approves.",
"המאמן שולח הזמנה": "The coach sends an invite",
"המתאמן מאשר או דוחה. עד שאישר, המאמן לא רואה אף סט.": "The trainee accepts or declines. Until then, the coach sees no sets at all.",
"הזמנה ממאמן עם כפתורי אישור ודחייה": "An invite from a coach with accept and decline buttons",
"הזמנה ממאמן": "Invite from a coach", "אשר": "Accept", "דחה": "Decline",
"מבטלים גישה בכל רגע": "Remove access at any time",
"לחיצה אחת אצל המתאמן, והשרת חוסם את המאמן מיד, לא רק המסך.": "One tap by the trainee, and the server blocks the coach at once, not just the screen.",
"שורת מאמן מחובר עם כפתור ביטול גישה": "A connected coach with a remove access button",
"המאמן שלך רואה את האימונים": "Your coach sees your workouts", "בטל גישה": "Remove access",
"שולחים תוכנית אימון": "Send a training plan",
"המאמן בונה תוכנית, והיא מחכה למתאמן במסך האימון.": "The coach builds a plan, and it waits for the trainee on the workout screen.",
"תוכנית שבועית: רגליים ביום ראשון, גב ביום שלישי": "A weekly plan: legs on Sunday, back on Tuesday",
"יום ראשון": "Sunday", "יום שלישי": "Tuesday", "רגליים, 5 תרגילים": "Legs, 5 exercises", "גב, 6 תרגילים": "Back, 6 exercises",
"כותבים הערה על סט": "Leave a note on a set",
"הערה קצרה על תרגיל או אימון, שהמתאמן רואה בפעם הבאה.": "A short note on an exercise or a workout, which the trainee sees next time.",
"הערה של מאמן על סט של Romanian Deadlift": "A coach's note on a Romanian Deadlift set",
"גב ישר בירידה": "Keep your back straight going down",
"מה ששואלים לפני שפותחים חשבון.": "What people ask before they sign up.",
"שלח שאלה במייל": "Email a question",
"זה עולה כסף?": "Does it cost anything?", "לא. אין מנוי, אין פרסומות ואין גרסה בתשלום.": "No. There is no subscription, no ads and no paid version.",
"צריך להוריד אפליקציה?": "Do I need to install an app?", "לא. SmartLift רץ בדפדפן של הטלפון, ושומרים אותו למסך הבית כמו אפליקציה.": "No. SmartLift runs in your phone's browser, and you can add it to your home screen like an app.",
"אפשר באנגלית?": "Is it in English?", "כן. עברית היא ברירת המחדל, ומחליפים לאנגלית בתפריט של החשבון.": "Yes. Hebrew is the default, and you switch to English in the account menu.",
"מה עם יום שבו אני עייף או חולה?": "What about a day I'm tired or sick?", "מסמנים את היום כלא רגיל, והוא לא נספר כירידה בהתקדמות.": "Mark the day as not a normal one, and it doesn't count as a drop in your progress.",
"מחקתי סט בטעות. מה עושים?": "I deleted a set by mistake. Now what?", "יש חמש שניות לבטל את המחיקה, והסט חוזר למקומו.": "You have five seconds to undo, and the set comes back.",
"מי רואה את האימונים שלי?": "Who sees my workouts?", "רק אתה. מאמן רואה אותם רק אחרי שאישרת, ועד שתבטל.": "Only you. A coach sees them only after you approve, and until you remove access.",
"פתח חשבון והתחל לרשום סטים": "Sign up and start logging sets",
"מתאמן או מאמן, אימייל וסיסמה, בחינם.": "Trainee or coach, an email and a password, free.",
"יומן אימוני כוח בעברית, פרויקט של מועדון המפתחים במכללה למנהל.": "A strength training log in Hebrew and English, a project of the College of Management developer club.",
"הקוד ב־GitHub": "The code on GitHub",
"תמונות מ־free-exercise-db, וידאו מ־Mixkit": "Photos from free-exercise-db, film from Mixkit",
"תמונות התרגילים: free-exercise-db (yuhonas), נחלת הכלל. הסרטון: Mixkit, קליפ 44411, ברישיון החינמי של Mixkit.": "Exercise photos: free-exercise-db (yuhonas), public domain. The film: Mixkit clip 44411, under the Mixkit free license.",
"פתח חשבון חינם": "Sign up free", "התחברות": "Log in", "חזרות, שיא חדש": "reps, new record",
"אימון": "Workout", "רישום": "Logging", "תרגילים": "Exercises", "מאמן": "Coach", "שאלות": "Questions",
"אפליקציה": "App", "המאגר": "Library", "עזרה": "Help",
"יד קדמית": "Biceps", "יד אחורית": "Triceps", "רגליים": "Legs", "חזה": "Chest", "גב": "Back", "כתפיים": "Shoulders", "בטן": "Abs", "ישבן": "Glutes",
"הוסף סט": "Add set", "זמן": "Time", "נפח": "Volume", "סטים": "Sets", "מנוחה": "Rest", "חזרות": "reps", "ק״ג": "kg",
}
for he in sorted(T, key=len, reverse=True):
    s = s.replace(he, T[he])
# the language, the direction and the switch back to Hebrew
s = s.replace('<html lang="he" dir="rtl"', '<html lang="en" dir="ltr"')
s = s.replace('<a class="nav__link" href="en/index.html" data-lang="en" lang="en">English</a>', '<a class="nav__link" href="../index.html" data-lang="he" lang="he">עברית</a>')
s = s.replace("<p class=\"t-stat\">0 ₪</p>", "<p class=\"t-stat\">₪0</p>")
# this page sits one folder deeper: shared files are one level up
s = re.sub(r'(src|href)="(assets|img|fonts)/', r'\1="../\2/', s)
s = re.sub(r'url\((fonts)/', r'url(../\1/', s)
s = s.replace('href="favicon.svg"', 'href="../favicon.svg"').replace('content="share.jpg"', 'content="../share.jpg"')
s = s.replace('src="hero.mp4"', 'src="../hero.mp4"')
left = re.findall(r'[֐-׿][^<>"]*', s)
left = [x for x in left if x not in ("עברית",)]
if left: print("untranslated:", left)
open(dst, "w", encoding="utf-8").write(s)
