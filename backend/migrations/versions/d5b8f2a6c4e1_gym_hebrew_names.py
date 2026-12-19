"""Clearer Hebrew names for the exercises people look for most

The names now start with the word people say in the gym (לג פרס, לאנג', פליי, ביצפס) and keep the plain
Hebrew in brackets. Before, "פרפר" meant both the machine and the dumbbell move, and "מכונת רגליים" meant nothing
to anyone who knows it as a leg press. New databases get the names from the library file. This changes the rows
of a database that already has them, and only a row that still has the old name: a name set by hand stays.

Revision ID: d5b8f2a6c4e1
Revises: a3d7e9b1c5f2
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'd5b8f2a6c4e1'
down_revision: Union[str, Sequence[str], None] = 'a3d7e9b1c5f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# English name (the key the library uses): (old Hebrew name, new Hebrew name)
RENAMES = {
    "Seated Dumbbell Press": ("לחיצת כתפיים עם דאמבלים בישיבה", "לחיצת כתפיים עם דאמבלים בישיבה (למתחילים)"),
    "Barbell Bench Press - Medium Grip": ("לחיצת חזה במוט, אחיזה בינונית", "בנץ' פרס עם מוט (לחיצת חזה)"),
    "Wide-Grip Barbell Bench Press": ("לחיצת חזה עם מוט באחיזה רחבה", "בנץ' פרס עם מוט באחיזה רחבה"),
    "Close-Grip Barbell Bench Press": ("לחיצת חזה במוט באחיזה צרה", "בנץ' פרס עם מוט באחיזה צרה"),
    "Barbell Incline Bench Press - Medium Grip": ("לחיצת חזה עליון במוט, אחיזה בינונית", "אינקליין פרס עם מוט (לחיצת חזה עליון)"),
    "Decline Barbell Bench Press": ("לחיצת חזה תחתון עם מוט", "דקליין פרס עם מוט (לחיצת חזה תחתון)"),
    "Dumbbell Bench Press": ("לחיצת חזה עם דאמבלים", "בנץ' פרס עם דאמבלים (לחיצת חזה)"),
    "Incline Dumbbell Press": ("לחיצת חזה עליון עם דאמבלים", "אינקליין פרס עם דאמבלים (חזה עליון)"),
    "Hammer Grip Incline DB Bench Press": ("לחיצת חזה עליון עם דאמבלים באחיזת פטיש", "אינקליין פרס עם דאמבלים באחיזת פטיש"),
    "Decline Dumbbell Bench Press": ("לחיצת חזה תחתון עם דאמבלים", "דקליין פרס עם דאמבלים (חזה תחתון)"),
    "Smith Machine Bench Press": ("לחיצת חזה במכונת סמית'", "בנץ' פרס בסמית'"),
    "Smith Machine Incline Bench Press": ("לחיצת חזה עליון במכונת סמית'", "אינקליין פרס בסמית'"),
    "Smith Machine Decline Press": ("לחיצת חזה תחתון במכונת סמית'", "דקליין פרס בסמית'"),
    "Machine Bench Press": ("לחיצת חזה במכונה", "צ'סט פרס (לחיצת חזה במכונה)"),
    "Heaving Snatch Balance": ("סנאץ' בלאנס", "סנאץ' בלאנס עם קפיצה (היבינג)"),
    "Squat with Bands": ("סקוואט עם גומיות", "סקוואט עם מוט וגומיות"),
    'Leg Press': ('מכונת רגליים', 'לג פרס (מכונת רגליים)'),
    'Narrow Stance Leg Press': ('מכונת רגליים בעמידה צרה', 'לג פרס בעמידה צרה'),
    'Smith Machine Leg Press': ("מכונת רגליים במכונת סמית'", "לג פרס במכונת סמית'"),
    'Leg Extensions': ('פשיטת ברכיים במכונה', 'לג אקסטנשן (פשיטת ברכיים)'),
    'Single-Leg Leg Extension': ('פשיטת ברך ברגל אחת', 'לג אקסטנשן ברגל אחת'),
    'Seated Leg Curl': ('כפיפת ברכיים בישיבה', 'לג קרל בישיבה (כפיפת ברכיים)'),
    'Lying Leg Curls': ('כפיפת ברכיים בשכיבה', 'לג קרל בשכיבה (כפיפת ברכיים)'),
    'Standing Leg Curl': ('כפיפת ברך בעמידה', 'לג קרל בעמידה (כפיפת ברך)'),
    'Barbell Lunge': ('מכרע עם מוט', "לאנג' עם מוט"),
    'Dumbbell Lunges': ('מכרעים עם דאמבלים', "לאנג' עם דאמבלים"),
    'Barbell Walking Lunge': ('מכרעים בהליכה עם מוט', "לאנג' בהליכה עם מוט"),
    'Bodyweight Walking Lunge': ('מכרעים בהליכה במשקל גוף', "לאנג' בהליכה במשקל גוף"),
    'Split Squats': ('סקוואט מפוצל', 'ספליט סקוואט'),
    'Split Squat with Dumbbells': ('סקוואט בולגרי עם דאמבלים', 'ספליט סקוואט עם דאמבלים'),
    'Barbell Hip Thrust': ("היפ ת'רסט עם מוט", 'היפ תראסט עם מוט'),
    'Butt Lift (Bridge)': ('הרמת ישבן (גשר)', 'גשר ישבן'),
    'Standing Calf Raises': ('הרמת עקבים בעמידה', 'תאומים בעמידה (הרמת עקבים)'),
    'Seated Calf Raise': ('הרמת עקבים בישיבה', 'תאומים בישיבה (הרמת עקבים)'),
    'Calf Press': ('לחיצת תאומים', 'תאומים במכונה (קאלף פרס)'),
    'Calf Press On The Leg Press Machine': ('לחיצת תאומים במכונת רגליים', 'תאומים במכונת לג פרס'),
    'Thigh Abductor': ('מכונת פיסוק רגליים', 'מכונת מרחיקים (פיסוק רגליים)'),
    'Thigh Adductor': ('מכונת סגירת רגליים', 'מכונת מקרבים (סגירת רגליים)'),
    'Dumbbell Flyes': ('פרפר עם דאמבלים', 'פליי עם דאמבלים'),
    'Incline Dumbbell Flyes': ('פרפר עם דאמבלים על ספסל משופע', 'פליי עם דאמבלים על ספסל משופע'),
    'Butterfly': ('פרפר', 'פרפר (פק דק)'),
    'Straight-Arm Pulldown': ('משיכה בזרועות ישרות', 'משיכת פולי עליון בזרועות ישרות'),
    'Underhand Cable Pulldowns': ('משיכת פולי באחיזה תחתונה', 'משיכת פולי עליון באחיזה הפוכה'),
    'Seated Cable Rows': ('חתירה בכבל בישיבה', 'חתירה בפולי תחתון בישיבה'),
    'Barbell Shrug': ('משיכת כתפיים עם מוט', 'שראגס עם מוט (הרמות כתפיים)'),
    'Dumbbell Shrug': ('משיכת כתפיים עם דאמבלים', 'שראגס עם דאמבלים (הרמות כתפיים)'),
    'Side Lateral Raise': ('הרמה צידית', 'הרמות צד עם דאמבלים (כתף אמצעית)'),
    'Seated Side Lateral Raise': ('הרמה צידית בישיבה', 'הרמות צד בישיבה עם דאמבלים'),
    'Cable Seated Lateral Raise': ('הרמה צידית בישיבה בכבל', 'הרמות צד בישיבה בכבל'),
    'Front Dumbbell Raise': ('הרמה קדמית עם דאמבלים', 'הרמות קדמיות עם דאמבלים (כתף קדמית)'),
    'Reverse Flyes': ('פרפר הפוך', 'פליי הפוך (כתף אחורית)'),
    'Reverse Machine Flyes': ('פרפר הפוך במכונה', 'פרפר הפוך במכונה (כתף אחורית)'),
    'Barbell Curl': ('כפיפת מרפקים עם מוט', 'כפיפת מרפקים עם מוט (ביצפס)'),
    'EZ-Bar Curl': ('כפיפת מרפקים עם מוט EZ', 'כפיפת מרפקים עם מוט EZ (ביצפס)'),
    'Dumbbell Bicep Curl': ('כפיפת מרפקים עם דאמבלים', 'כפיפת מרפקים עם דאמבלים (ביצפס)'),
    'Hammer Curls': ('כפיפת פטיש', 'כפיפת פטיש (האמר קרל)'),
    'Preacher Curl': ('כפיפת מרפקים על ספסל סקוט', 'כפיפת מרפקים על ספסל סקוט (סקוט קרל)'),
    'Triceps Pushdown': ('פשיטת תלת ראשי בכבל', 'פשיטת מרפקים בפולי עליון (טריצפס)'),
    'Triceps Pushdown - Rope Attachment': ('פשיטת תלת ראשי בכבל עם חבל', 'פשיטת מרפקים בפולי עליון עם חבל'),
    'Triceps Pushdown - V-Bar Attachment': ('פשיטת תלת ראשי בכבל עם ידית V', 'פשיטת מרפקים בפולי עליון עם ידית V'),
    'Reverse Grip Triceps Pushdown': ('פשיטת תלת ראשי בכבל באחיזה הפוכה', 'פשיטת מרפקים בפולי עליון באחיזה הפוכה'),
    'EZ-Bar Skullcrusher': ('פשיטת מרפקים בשכיבה עם מוט EZ', "פשיטת מרפקים בשכיבה עם מוט EZ (פרנץ' פרס)"),
    'Reverse Crunch': ('כפיפת בטן הפוכה', "הרמת אגן (קראנץ' הפוך)"),
    'Side Bridge': ('גשר צידי', 'פלאנק צידי'),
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
