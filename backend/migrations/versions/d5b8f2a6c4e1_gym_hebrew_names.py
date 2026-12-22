"""Hebrew names the way people say them in the gym, one name for each family

Lunge is לאנג', bench press is בנץ' פרס and cable is פולי. Fly stays פרפר, shrug stays משיכת כתפיים, and incline and
decline are שיפוע עליון and שיפוע תחתון. Every dumbbell exercise says so in its name. The other words for each of them
are in the search (data/exercise_aliases_he.json).

New databases get the names from the library file. This changes the rows of a database that already has them,
and only a row that still has the old name: a name set by hand stays.

Revision ID: d5b8f2a6c4e1
Revises: c5d9e3f7a1b4
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'd5b8f2a6c4e1'
down_revision: Union[str, Sequence[str], None] = 'c5d9e3f7a1b4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# English name (the key the library uses): (old Hebrew name, new Hebrew name)
RENAMES = {
    'Alternating Cable Shoulder Press': ('לחיצת כתפיים בכבלים לסירוגין', 'לחיצת כתפיים בפולי לסירוגין'),
    'Barbell Bench Press - Medium Grip': ('לחיצת חזה במוט, אחיזה בינונית', "בנץ' פרס עם מוט (לחיצת חזה)"),
    'Barbell Curl': ('כפיפת מרפקים עם מוט', 'כפיפת מרפקים עם מוט (ביצפס)'),
    'Barbell Hip Thrust': ("היפ ת'רסט עם מוט", 'היפ תראסט עם מוט'),
    'Barbell Incline Bench Press - Medium Grip': ('לחיצת חזה עליון במוט, אחיזה בינונית', "בנץ' פרס בשיפוע עליון עם מוט"),
    'Barbell Lunge': ('מכרע עם מוט', "לאנג' עם מוט"),
    'Barbell Walking Lunge': ('מכרעים בהליכה עם מוט', "לאנג' בהליכה עם מוט"),
    'Bench Press - Powerlifting': ('לחיצת חזה, פאוורליפטינג', "בנץ' פרס, פאוורליפטינג"),
    'Bench Press - With Bands': ('לחיצת חזה עם גומיות', "בנץ' פרס עם גומיות"),
    'Bench Press with Chains': ('לחיצת חזה עם שרשראות', "בנץ' פרס עם שרשראות"),
    'Bent Over Dumbbell Rear Delt Raise With Head On Bench': ('הרמת כתף אחורית בהטיה עם הראש על ספסל', 'הרמת כתף אחורית בהטיה עם הראש על ספסל עם דאמבלים'),
    'Bent Over Low-Pulley Side Lateral': ('הרמה צידית בהטיה בגלגלת תחתונה', 'הרמה צידית בהטיה בפולי תחתון'),
    'Bodyweight Walking Lunge': ('מכרעים בהליכה במשקל גוף', "לאנג' בהליכה במשקל גוף"),
    'Bosu Ball Cable Crunch With Side Bends': ('כפיפת בטן בכבל על בוסו עם הטיות לצדדים', 'כפיפת בטן בפולי על בוסו עם הטיות לצדדים'),
    'Butt Lift (Bridge)': ('הרמת ישבן (גשר)', 'גשר ישבן'),
    'Butterfly': ('פרפר', 'פרפר במכונה (פק דק)'),
    'Cable Chest Press': ('לחיצת חזה בכבל', 'לחיצת חזה בפולי'),
    'Cable Crossover': ('קרוס אובר בכבלים', 'קרוס אובר בפולי'),
    'Cable Crunch': ('כפיפת בטן בכבל', 'כפיפת בטן בפולי'),
    'Cable Deadlifts': ('דדליפט בכבל', 'דדליפט בפולי'),
    'Cable Hammer Curls - Rope Attachment': ('כפיפת פטיש בכבל עם חבל', 'כפיפת פטיש בפולי עם חבל'),
    'Cable Hip Adduction': ('קירוב ירך בכבל', 'קירוב ירך בפולי'),
    'Cable Incline Pushdown': ('פשיטת מרפקים בכבל בשיפוע', 'פשיטת מרפקים בפולי בשיפוע'),
    'Cable Incline Triceps Extension': ('פשיטת תלת ראשי בכבל בשיפוע', 'פשיטת תלת ראשי בפולי בשיפוע'),
    'Cable Internal Rotation': ('סיבוב פנימי בכבל', 'סיבוב פנימי בפולי'),
    'Cable Iron Cross': ('צלב ברזל בכבלים', 'צלב ברזל בפולי'),
    'Cable Judo Flip': ("היפוך ג'ודו בכבל", "היפוך ג'ודו בפולי"),
    'Cable Lying Triceps Extension': ('פשיטת תלת ראשי בכבל בשכיבה', 'פשיטת תלת ראשי בפולי בשכיבה'),
    'Cable One Arm Tricep Extension': ('פשיטת תלת ראשי ביד אחת בכבל', 'פשיטת תלת ראשי ביד אחת בפולי'),
    'Cable Preacher Curl': ('כפיפת מרפקים בכבל על ספסל סקוט', 'כפיפת מרפקים בפולי על ספסל סקוט'),
    'Cable Rear Delt Fly': ('פרפר כתף אחורית בכבלים', 'פרפר הפוך בפולי (כתף אחורית)'),
    'Cable Reverse Crunch': ('כפיפת בטן הפוכה בכבל', 'כפיפת בטן הפוכה בפולי'),
    'Cable Rope Overhead Triceps Extension': ('פשיטת תלת ראשי מעל הראש בכבל עם חבל', 'פשיטת תלת ראשי מעל הראש בפולי עם חבל'),
    'Cable Rope Rear-Delt Rows': ('חתירה לכתף אחורית בכבל עם חבל', 'חתירה לכתף אחורית בפולי עם חבל'),
    'Cable Russian Twists': ('סיבובי רוסי בכבל', 'סיבובי רוסי בפולי'),
    'Cable Seated Crunch': ('כפיפת בטן בישיבה בכבל', 'כפיפת בטן בישיבה בפולי'),
    'Cable Seated Lateral Raise': ('הרמה צידית בישיבה בכבל', 'הרמות צד בישיבה בפולי'),
    'Cable Shoulder Press': ('לחיצת כתפיים בכבלים', 'לחיצת כתפיים בפולי'),
    'Cable Shrugs': ('משיכת כתפיים בכבל', 'משיכת כתפיים בפולי'),
    'Cable Wrist Curl': ('כפיפת פרק כף יד בכבל', 'כפיפת פרק כף יד בפולי'),
    'Calf Press': ('לחיצת תאומים', 'תאומים במכונה (קאלף פרס)'),
    'Calf Press On The Leg Press Machine': ('לחיצת תאומים במכונת רגליים', 'תאומים במכונת לג פרס'),
    'Close-Grip Barbell Bench Press': ('לחיצת חזה במוט באחיזה צרה', "בנץ' פרס עם מוט באחיזה צרה"),
    'Crossover Reverse Lunge': ('מכרע אחורי מוצלב', "לאנג' אחורי מוצלב"),
    'Decline Barbell Bench Press': ('לחיצת חזה תחתון עם מוט', "בנץ' פרס בשיפוע תחתון עם מוט"),
    'Decline Close-Grip Bench To Skull Crusher': ('לחיצה צרה בשיפוע שלילי לפשיטת מרפקים', 'לחיצה צרה בשיפוע תחתון לפשיטת מרפקים'),
    'Decline Crunch': ('כפיפת בטן בשיפוע שלילי', 'כפיפת בטן בשיפוע תחתון'),
    'Decline Dumbbell Bench Press': ('לחיצת חזה תחתון עם דאמבלים', "בנץ' פרס בשיפוע תחתון עם דאמבלים"),
    'Decline Dumbbell Flyes': ('פרפר עם דאמבלים בשיפוע שלילי', 'פרפר בשיפוע תחתון עם דאמבלים'),
    'Decline Dumbbell Triceps Extension': ('פשיטת תלת ראשי עם דאמבל בשיפוע שלילי', 'פשיטת תלת ראשי עם דאמבל בשיפוע תחתון'),
    'Decline EZ Bar Triceps Extension': ('פשיטת תלת ראשי עם מוט EZ בשיפוע שלילי', 'פשיטת תלת ראשי עם מוט EZ בשיפוע תחתון'),
    'Decline Oblique Crunch': ('כפיפת בטן אלכסונית בשיפוע שלילי', 'כפיפת בטן אלכסונית בשיפוע תחתון'),
    'Decline Push-Up': ('שכיבות סמיכה בשיפוע שלילי', 'שכיבות סמיכה בשיפוע תחתון'),
    'Decline Reverse Crunch': ('כפיפת בטן הפוכה בשיפוע שלילי', 'כפיפת בטן הפוכה בשיפוע תחתון'),
    'Decline Smith Press': ("לחיצה בשיפוע שלילי במכונת סמית'", "לחיצה בשיפוע תחתון במכונת סמית'"),
    'Dumbbell Bench Press': ('לחיצת חזה עם דאמבלים', "בנץ' פרס עם דאמבלים (לחיצת חזה)"),
    'Dumbbell Bench Press with Neutral Grip': ('לחיצת חזה עם דאמבלים באחיזה ניטרלית', "בנץ' פרס עם דאמבלים באחיזה ניטרלית"),
    'Dumbbell Bicep Curl': ('כפיפת מרפקים עם דאמבלים', 'כפיפת מרפקים עם דאמבלים (ביצפס)'),
    'Dumbbell Lunges': ('מכרעים עם דאמבלים', "לאנג' עם דאמבלים"),
    'Dumbbell Lying One-Arm Rear Lateral Raise': ('הרמה צידית אחורית ביד אחת בשכיבה', 'הרמה צידית אחורית ביד אחת בשכיבה עם דאמבל'),
    'Dumbbell One-Arm Shoulder Press': ('לחיצת כתף ביד אחת עם דאמבל', 'לחיצת כתף ביד אחת עם דאמבל בעמידה'),
    'Dumbbell Rear Lunge': ('מכרע אחורי עם דאמבלים', "לאנג' אחורי עם דאמבלים"),
    'Dumbbell Shoulder Press': ('לחיצת כתפיים עם דאמבלים', 'לחיצת כתפיים עם דאמבלים בישיבה'),
    'EZ-Bar Curl': ('כפיפת מרפקים עם מוט EZ', 'כפיפת מרפקים עם מוט EZ (ביצפס)'),
    'EZ-Bar Skullcrusher': ('פשיטת מרפקים בשכיבה עם מוט EZ', "פשיטת מרפקים בשכיבה עם מוט EZ (פרנץ' פרס)"),
    'Elevated Back Lunge': ('מכרע אחורי מוגבה', "לאנג' אחורי מוגבה"),
    'Elevated Cable Rows': ('חתירה בכבל מוגבה', 'חתירה בפולי מוגבה'),
    'External Rotation with Cable': ('סיבוב חיצוני עם כבל', 'סיבוב חיצוני בפולי'),
    'Flat Bench Cable Flyes': ('פרפר בכבלים על ספסל ישר', 'פרפר בפולי על ספסל ישר'),
    'Front Cable Raise': ('הרמה קדמית בכבל', 'הרמה קדמית בפולי'),
    'Front Dumbbell Raise': ('הרמה קדמית עם דאמבלים', 'הרמות קדמיות עם דאמבלים (כתף קדמית)'),
    'Hammer Curls': ('כפיפת פטיש', 'כפיפת פטיש (האמר קרל)'),
    'Hammer Grip Incline DB Bench Press': ('לחיצת חזה עליון עם דאמבלים באחיזת פטיש', "בנץ' פרס בשיפוע עליון עם דאמבלים באחיזת פטיש"),
    'Heaving Snatch Balance': ("סנאץ' בלאנס", "סנאץ' בלאנס עם קפיצה (היבינג)"),
    'High Cable Curls': ('כפיפת מרפקים בכבל גבוה', 'כפיפת מרפקים בפולי עליון'),
    'Incline Cable Chest Press': ('לחיצת חזה עליון בכבלים', 'לחיצת חזה בשיפוע עליון בפולי'),
    'Incline Cable Flye': ('פרפר עליון בכבלים', 'פרפר בשיפוע עליון בפולי'),
    'Incline Dumbbell Bench With Palms Facing In': ('לחיצת חזה עליון עם דאמבלים, כפות פנימה', "בנץ' פרס בשיפוע עליון עם דאמבלים, כפות פנימה"),
    'Incline Dumbbell Flyes': ('פרפר עם דאמבלים על ספסל משופע', 'פרפר בשיפוע עליון עם דאמבלים'),
    'Incline Dumbbell Flyes - With A Twist': ('פרפר עם דאמבלים על ספסל משופע עם סיבוב', 'פרפר בשיפוע עליון עם דאמבלים וסיבוב'),
    'Incline Dumbbell Press': ('לחיצת חזה עליון עם דאמבלים', "בנץ' פרס בשיפוע עליון עם דאמבלים"),
    'Kettlebell Turkish Get-Up (Lunge style)': ('קימה טורקית עם קטלבל (סגנון מכרע)', "קימה טורקית עם קטלבל (סגנון לאנג')"),
    'Kneeling Cable Crunch With Alternating Oblique Twists': ('כפיפת בטן בכריעה בכבל עם סיבובים אלכסוניים לסירוגין', 'כפיפת בטן בכריעה בפולי עם סיבובים אלכסוניים לסירוגין'),
    'Kneeling Cable Triceps Extension': ('פשיטת תלת ראשי בכבל בכריעה', 'פשיטת תלת ראשי בפולי בכריעה'),
    'Kneeling High Pulley Row': ('חתירה בגלגלת גבוהה בכריעה', 'חתירה בפולי עליון בכריעה'),
    'Kneeling Single-Arm High Pulley Row': ('חתירה ביד אחת בגלגלת גבוהה בכריעה', 'חתירה ביד אחת בפולי עליון בכריעה'),
    'Leg Extensions': ('פשיטת ברכיים במכונה', 'לג אקסטנשן (פשיטת ברכיים)'),
    'Leg Press': ('מכונת רגליים', 'לג פרס (מכונת רגליים)'),
    'Leverage Decline Chest Press': ('לחיצת חזה תחתון במכונת מנוף', 'לחיצת חזה בשיפוע תחתון במכונת מנוף'),
    'Leverage Incline Chest Press': ('לחיצת חזה עליון במכונת מנוף', 'לחיצת חזה בשיפוע עליון במכונת מנוף'),
    'Low Cable Crossover': ('קרוס אובר בכבל תחתון', 'קרוס אובר בפולי תחתון'),
    'Low Cable Triceps Extension': ('פשיטת תלת ראשי בכבל תחתון', 'פשיטת תלת ראשי בפולי תחתון'),
    'Low Pulley Row To Neck': ('חתירה בגלגלת תחתונה לצוואר', 'חתירה בפולי תחתון לצוואר'),
    'Lunge Pass Through': ('מכרע עם העברה בין הרגליים', "לאנג' עם העברה בין הרגליים"),
    'Lunge Sprint': ('ספרינט מכרעים', "ספרינט לאנג'ים"),
    'Lying Cable Curl': ('כפיפת מרפקים בכבל בשכיבה', 'כפיפת מרפקים בפולי בשכיבה'),
    'Lying Close-Grip Bar Curl On High Pulley': ('כפיפת מרפקים בשכיבה באחיזה צרה בגלגלת גבוהה', 'כפיפת מרפקים בשכיבה באחיזה צרה בפולי עליון'),
    'Lying Leg Curls': ('כפיפת ברכיים בשכיבה', 'לג קרל בשכיבה (כפיפת ברכיים)'),
    'Machine Bench Press': ('לחיצת חזה במכונה', "לחיצת חזה במכונה (צ'סט פרס)"),
    'Narrow Stance Leg Press': ('מכונת רגליים בעמידה צרה', 'לג פרס בעמידה צרה'),
    'One-Arm High-Pulley Cable Side Bends': ('הטיית גו לצד ביד אחת בגלגלת גבוהה', 'הטיית גו לצד ביד אחת בפולי עליון'),
    'One-Legged Cable Kickback': ('בעיטה לאחור בכבל ברגל אחת', 'בעיטה לאחור בפולי ברגל אחת'),
    'One Arm Dumbbell Bench Press': ('לחיצת חזה ביד אחת עם דאמבל', "בנץ' פרס ביד אחת עם דאמבל"),
    'One Arm Dumbbell Preacher Curl': ('כפיפת מרפק ביד אחת על ספסל סקוט', 'כפיפת מרפק ביד אחת על ספסל סקוט עם דאמבל'),
    'One Arm Pronated Dumbbell Triceps Extension': ('פשיטת תלת ראשי ביד אחת באחיזה עליונה', 'פשיטת תלת ראשי ביד אחת באחיזה עליונה עם דאמבל'),
    'One Arm Supinated Dumbbell Triceps Extension': ('פשיטת תלת ראשי ביד אחת באחיזה תחתונה', 'פשיטת תלת ראשי ביד אחת באחיזה תחתונה עם דאמבל'),
    'Overhead Cable Curl': ('כפיפת מרפקים בכבל מעל הראש', 'כפיפת מרפקים בפולי מעל הראש'),
    'Preacher Curl': ('כפיפת מרפקים על ספסל סקוט', 'כפיפת מרפקים על ספסל סקוט (סקוט קרל)'),
    'Preacher Hammer Dumbbell Curl': ('כפיפת פטיש על ספסל סקוט', 'כפיפת פטיש על ספסל סקוט עם דאמבלים'),
    'Reverse Band Bench Press': ('לחיצת חזה עם גומיות הפוכות', "בנץ' פרס עם גומיות הפוכות"),
    'Reverse Cable Curl': ('כפיפת מרפקים הפוכה בכבל', 'כפיפת מרפקים הפוכה בפולי'),
    'Reverse Crunch': ('כפיפת בטן הפוכה', "הרמת אגן (קראנץ' הפוך)"),
    'Reverse Flyes': ('פרפר הפוך', 'פרפר הפוך עם דאמבלים (כתף אחורית)'),
    'Reverse Grip Triceps Pushdown': ('פשיטת תלת ראשי בכבל באחיזה הפוכה', 'פשיטת מרפקים בפולי עליון באחיזה הפוכה'),
    'Reverse Machine Flyes': ('פרפר הפוך במכונה', 'פרפר הפוך במכונה (כתף אחורית)'),
    'Seated Bent-Over One-Arm Dumbbell Triceps Extension': ('פשיטת תלת ראשי ביד אחת בישיבה בהטיה', 'פשיטת תלת ראשי ביד אחת בישיבה בהטיה עם דאמבל'),
    'Seated Bent-Over Two-Arm Dumbbell Triceps Extension': ('פשיטת תלת ראשי בשתי ידיים בישיבה בהטיה', 'פשיטת תלת ראשי בשתי ידיים בישיבה בהטיה עם דאמבלים'),
    'Seated Cable Rows': ('חתירה בכבל בישיבה', 'חתירה בפולי תחתון בישיבה'),
    'Seated Cable Shoulder Press': ('לחיצת כתפיים בכבל בישיבה', 'לחיצת כתפיים בפולי בישיבה'),
    'Seated Calf Raise': ('הרמת עקבים בישיבה', 'תאומים בישיבה (הרמת עקבים)'),
    'Seated Dumbbell Press': ('לחיצת כתפיים עם דאמבלים בישיבה', 'לחיצת כתפיים עם דאמבלים בישיבה (למתחילים)'),
    'Seated Leg Curl': ('כפיפת ברכיים בישיבה', 'לג קרל בישיבה (כפיפת ברכיים)'),
    'Seated One-Arm Dumbbell Palms-Down Wrist Curl': ('כפיפת פרק כף יד ביד אחת בישיבה, כף למטה', 'כפיפת פרק כף יד ביד אחת בישיבה עם דאמבל, כף למטה'),
    'Seated One-Arm Dumbbell Palms-Up Wrist Curl': ('כפיפת פרק כף יד ביד אחת בישיבה, כף למעלה', 'כפיפת פרק כף יד ביד אחת בישיבה עם דאמבל, כף למעלה'),
    'Seated One-arm Cable Pulley Rows': ('חתירה ביד אחת בגלגלת בישיבה', 'חתירה ביד אחת בפולי בישיבה'),
    'Seated Side Lateral Raise': ('הרמה צידית בישיבה', 'הרמות צד בישיבה עם דאמבלים'),
    'Seated Two-Arm Palms-Up Low-Pulley Wrist Curl': ('כפיפת פרק כף יד בשתי ידיים בגלגלת תחתונה בישיבה, כפות למעלה', 'כפיפת פרק כף יד בשתי ידיים בפולי תחתון בישיבה, כפות למעלה'),
    'Side Bridge': ('גשר צידי', 'פלאנק צידי'),
    'Side Lateral Raise': ('הרמה צידית', 'הרמות צד עם דאמבלים (כתף אמצעית)'),
    'Single-Arm Cable Crossover': ('קרוס אובר ביד אחת בכבל', 'קרוס אובר ביד אחת בפולי'),
    'Single-Leg Leg Extension': ('פשיטת ברך ברגל אחת', 'לג אקסטנשן ברגל אחת'),
    'Smith Machine Bench Press': ("לחיצת חזה במכונת סמית'", "בנץ' פרס בסמית'"),
    'Smith Machine Close-Grip Bench Press': ("לחיצת חזה באחיזה צרה במכונת סמית'", "בנץ' פרס באחיזה צרה בסמית'"),
    'Smith Machine Decline Press': ("לחיצת חזה תחתון במכונת סמית'", "בנץ' פרס בשיפוע תחתון בסמית'"),
    'Smith Machine Incline Bench Press': ("לחיצת חזה עליון במכונת סמית'", "בנץ' פרס בשיפוע עליון בסמית'"),
    'Smith Machine Leg Press': ("מכונת רגליים במכונת סמית'", "לג פרס במכונת סמית'"),
    'Split Jump': ('קפיצת מכרע', "קפיצת לאנג'"),
    'Split Squat with Dumbbells': ('סקוואט בולגרי עם דאמבלים', 'ספליט סקוואט עם דאמבלים'),
    'Split Squats': ('סקוואט מפוצל', 'ספליט סקוואט'),
    'Squat with Bands': ('סקוואט עם גומיות', 'סקוואט עם מוט וגומיות'),
    'Standing Bent-Over One-Arm Dumbbell Triceps Extension': ('פשיטת תלת ראשי ביד אחת בעמידה בהטיה', 'פשיטת תלת ראשי ביד אחת בעמידה בהטיה עם דאמבל'),
    'Standing Bent-Over Two-Arm Dumbbell Triceps Extension': ('פשיטת תלת ראשי בשתי ידיים בעמידה בהטיה', 'פשיטת תלת ראשי בשתי ידיים בעמידה בהטיה עם דאמבלים'),
    'Standing Biceps Cable Curl': ('כפיפת מרפקים בכבל בעמידה', 'כפיפת מרפקים בפולי בעמידה'),
    'Standing Cable Chest Press': ('לחיצת חזה בכבל בעמידה', 'לחיצת חזה בפולי בעמידה'),
    'Standing Cable Lift': ('הרמה בכבל בעמידה', 'הרמה בפולי בעמידה'),
    'Standing Cable Wood Chop': ('חיטוב עץ בכבל בעמידה', 'חיטוב עץ בפולי בעמידה'),
    'Standing Calf Raises': ('הרמת עקבים בעמידה', 'תאומים בעמידה (הרמת עקבים)'),
    'Standing Leg Curl': ('כפיפת ברך בעמידה', 'לג קרל בעמידה (כפיפת ברך)'),
    'Standing Low-Pulley Deltoid Raise': ('הרמת כתף בגלגלת תחתונה בעמידה', 'הרמת כתף בפולי תחתון בעמידה'),
    'Standing Low-Pulley One-Arm Triceps Extension': ('פשיטת תלת ראשי ביד אחת בגלגלת תחתונה בעמידה', 'פשיטת תלת ראשי ביד אחת בפולי תחתון בעמידה'),
    'Standing One-Arm Cable Curl': ('כפיפת מרפק ביד אחת בכבל בעמידה', 'כפיפת מרפק ביד אחת בפולי בעמידה'),
    'Standing One-Arm Dumbbell Curl Over Incline Bench': ('כפיפת מרפק ביד אחת בעמידה מעל ספסל משופע', 'כפיפת מרפק ביד אחת בעמידה מעל ספסל משופע עם דאמבל'),
    'Standing Palm-In One-Arm Dumbbell Press': ('לחיצת כתף ביד אחת בעמידה, כף פנימה', 'לחיצת כתף ביד אחת בעמידה עם דאמבל, כף פנימה'),
    'Standing Palms-In Dumbbell Press': ('לחיצת כתפיים בעמידה, כפות פנימה', 'לחיצת כתפיים בעמידה עם דאמבלים, כפות פנימה'),
    'Straight-Arm Pulldown': ('משיכה בזרועות ישרות', 'משיכת פולי עליון בזרועות ישרות'),
    'Thigh Abductor': ('מכונת פיסוק רגליים', 'מכונת מרחיקים (פיסוק רגליים)'),
    'Thigh Adductor': ('מכונת סגירת רגליים', 'מכונת מקרבים (סגירת רגליים)'),
    'Triceps Pushdown': ('פשיטת תלת ראשי בכבל', 'פשיטת מרפקים בפולי עליון (טריצפס)'),
    'Triceps Pushdown - Rope Attachment': ('פשיטת תלת ראשי בכבל עם חבל', 'פשיטת מרפקים בפולי עליון עם חבל'),
    'Triceps Pushdown - V-Bar Attachment': ('פשיטת תלת ראשי בכבל עם ידית V', 'פשיטת מרפקים בפולי עליון עם ידית V'),
    'Two-Arm Dumbbell Preacher Curl': ('כפיפת מרפקים בשתי ידיים על ספסל סקוט', 'כפיפת מרפקים בשתי ידיים על ספסל סקוט עם דאמבלים'),
    'Underhand Cable Pulldowns': ('משיכת פולי באחיזה תחתונה', 'משיכת פולי עליון באחיזה הפוכה'),
    'Upright Cable Row': ('משיכה לסנטר בכבל', 'משיכה לסנטר בפולי'),
    'V-Bar Pulldown': ('משיכת פולי עם ידית V', 'משיכת פולי עליון עם ידית V'),
    'Wide-Grip Barbell Bench Press': ('לחיצת חזה עם מוט באחיזה רחבה', "בנץ' פרס עם מוט באחיזה רחבה"),
    'Wide-Grip Decline Barbell Bench Press': ('לחיצת חזה תחתון עם מוט באחיזה רחבה', "בנץ' פרס בשיפוע תחתון עם מוט באחיזה רחבה"),
    'Wide-Grip Pulldown Behind The Neck': ('משיכת פולי מאחורי הצוואר באחיזה רחבה', 'משיכת פולי עליון מאחורי הצוואר באחיזה רחבה'),
}


def _rename(old_index: int, new_index: int) -> None:
    exercise = sa.table('exercise', sa.column('name', sa.String), sa.column('name_he', sa.String))
    for name, names in RENAMES.items():
        op.execute(
            exercise.update()
            .where(exercise.c.name == name, exercise.c.name_he == names[old_index])
            .values(name_he=names[new_index])
        )


def upgrade() -> None:
    _rename(0, 1)


def downgrade() -> None:
    _rename(1, 0)
