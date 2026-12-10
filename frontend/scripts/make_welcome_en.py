# Builds public/welcome/en/index.html from the Hebrew page: same markup, English words, left to right.
# Run after changing the Hebrew page: python scripts/make_welcome_en.py public/welcome/index.html public/welcome/en/index.html
import re, sys
src, dst = sys.argv[1], sys.argv[2]
s = open(src, encoding="utf-8").read()
T = {
"יומן האימונים שלך לחדר הכושר": "Your training log for the gym",
"אפליקציה חינמית בדפדפן של הטלפון לרישום סטים, עם 876 תרגילים, טיימר מנוחה ושיאים שמזוהים לבד.": "A free app in your phone's browser for logging sets, with 876 exercises, a rest timer and records it spots by itself.",
"רושמים משקל וחזרות בשתי לחיצות. חינם, בעברית ובאנגלית.": "Log weight and reps in two taps. Free, in English and Hebrew.",
"דילוג לתוכן": "Skip to content",
"ראשי": "Main",
"תפריט": "Menu",
"מתאמן מרים משקל בחדר כושר": "A man lifting a barbell in a gym",
"רושמים כל סט בשתי לחיצות, ורואים את ההתקדמות: זמן, נפח ושיאים. 876 תרגילים, בחינם ובלי להוריד אפליקציה.": "Log every set in two taps and see your progress: time, volume and records. 876 exercises, free, with nothing to install.",
"ככה זה נראה": "See how it looks",
"עצור את הסרטון": "Pause the film",
"הפעל את הסרטון": "Play the film",
"כל האימון במסך אחד": "Your whole workout on one screen",
"רואים את הסטים שעשית, הסט הבא כבר מוכן לרישום, וטיימר המנוחה מתחיל לבד.": "See the sets you've done, with the next one ready to log. The rest timer starts by itself.",
"מסך האימון: רשימת תרגילי היום, ובתרגיל הפתוח שלושה סטים, שיא חדש של 95 ק״ג וטיימר מנוחה": "The workout screen: today's exercises, and in the open one three sets, a new 95 kg record and a rest timer",
"יום רגליים": "Legs day",
"שבת, 32 דקות": "Saturday, 32 minutes",
"יום רביעי, עד": "Wednesday, up to",
"יום שני, עד": "Monday, up to",
"יום שני, 4 סטים": "Monday, 4 sets",
"סטים, עד": "sets, up to",
"השבוע": "This week",
"הושלם": "Done",
"עכשיו": "Now",
"בפעם הקודמת, יום שבת שעבר": "Last time, last Saturday",
"השיא הקודם בתרגיל": "Previous record in this exercise",
"יש לך מאמן? ": "Have a coach? ",
"בקרוב תעבדו כאן יחד.": "Soon you'll work together here.",
"מתחברים עם קוד": "Connect with a code",
"המאמן נותן לך קוד, ואתה שולח לו בקשה. בלי בקשה ממך הוא לא רואה כלום.": "Your coach gives you a code, and you send a request. Without it, they see nothing.",
"מנתקים בכל רגע": "Disconnect at any time",
"לחיצה אחת, והוא כבר לא רואה את האימונים שלך.": "One tap, and they can no longer see your workouts.",
"תוכנית והערות": "Plans and notes",
"הוא שולח תוכנית ומעיר על תרגילים, והכל מחכה לך במסך האימון.": "They send a plan and comment on exercises, and it all waits for you on the workout screen.",
"השבוע של ארבעה מתאמנים: משקולת על המוט בכל יום שהתאמנו": "Four trainees' week: a plate on the bar for each day they trained",
"התאמנו בשבוע האחרון": "Trained in the last week",
"האימון הבא שלך מתחיל כאן": "Your next workout starts here",
"אימייל, סיסמה וזהו. בחינם.": "An email, a password, and that's it. Free.",
"הקוד ב־GitHub": "The code on GitHub",
"תמונות מ־free-exercise-db, וידאו מ־Mixkit": "Photos from free-exercise-db, film from Mixkit",
"תמונות התרגילים: free-exercise-db (yuhonas), נחלת הכלל. הסרטון: Mixkit, קליפ 44411, ברישיון החינמי של Mixkit.": "Exercise photos: free-exercise-db (yuhonas), public domain. The film: Mixkit clip 44411, under the Mixkit free license.",
"פתח חשבון חינם": "Sign up free",
"התחברות": "Log in",
"חזרות, שיא חדש": "reps, new record",
"אימון": "Workout",
"רישום": "Logging",
"תרגילים": "Exercises",
"מאמן": "Coach",
"אפליקציה": "App",
"רגליים": "Legs",
"הוסף סט": "Add set",
"זמן": "Time",
"נפח": "Volume",
"סטים": "Sets",
"מנוחה": "Rest",
"חזרות": "reps",
"ק״ג": "kg",
}
for he in sorted(T, key=len, reverse=True):
    s = s.replace(he, T[he])
# the language, the direction and the switch back to Hebrew
s = s.replace('<html lang="he" dir="rtl"', '<html lang="en" dir="ltr"')
s = s.replace('<a class="nav__link" href="en/index.html" data-lang="en" lang="en">English</a>', '<a class="nav__link" href="../index.html" data-lang="he" lang="he">עברית</a>')
# this page sits one folder deeper: shared files are one level up
s = re.sub(r'(src|href|poster)="(assets|img|fonts)/', r'\1="../\2/', s)
s = re.sub(r'url\((fonts)/', r'url(../\1/', s)
s = s.replace('href="favicon.svg"', 'href="../favicon.svg"').replace('content="share.jpg"', 'content="../share.jpg"')
s = s.replace('src="hero.mp4"', 'src="../hero.mp4"')
left = re.findall(r'[֐-׿][^<>"]*', s)
left = [x for x in left if x not in ("עברית",)]
if left: print("untranslated:", left)
open(dst, "w", encoding="utf-8").write(s)
