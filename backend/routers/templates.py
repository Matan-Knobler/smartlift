"""Ready made programs. They are the same for everyone and nobody edits them, so they live in the
code. Choosing one saves a normal program, which the user can then change."""

from fastapi import APIRouter, Depends
from sqlmodel import Session, col, select

from auth import get_current_user
from database import get_session
from models import Exercise, User
from schemas import TemplateDayPublic, TemplateExercisePublic, TemplatePublic

router = APIRouter()

# One exercise of a day: its name in the library, sets, reps. The weight is left to the trainee
SQUAT = ("Barbell Squat", 3, 8)
BENCH = ("Barbell Bench Press - Medium Grip", 3, 8)
ROW = ("Bent Over Barbell Row", 3, 10)
SHOULDER_PRESS = ("Seated Dumbbell Press", 3, 10)
ROMANIAN_DEADLIFT = ("Romanian Deadlift", 3, 10)
PULLDOWN = ("Wide-Grip Lat Pulldown", 3, 10)
INCLINE_PRESS = ("Incline Dumbbell Press", 3, 10)
CABLE_ROW = ("Seated Cable Rows", 3, 12)
LEG_PRESS = ("Leg Press", 3, 12)
LEG_CURL = ("Lying Leg Curls", 3, 12)
CALF_RAISE = ("Standing Calf Raises", 3, 15)
LATERAL_RAISE = ("Side Lateral Raise", 3, 15)
BICEP_CURL = ("Barbell Curl", 3, 12)
TRICEPS = ("Triceps Pushdown", 3, 12)
FACE_PULL = ("Face Pull", 3, 15)
DEAD_BUG = ("Dead Bug", 3, 10)

# The keys are translated on the screen, so a plan is saved in the user's language
TEMPLATES = {
    "fullBody": {"fullBody": [SQUAT, BENCH, ROW, SHOULDER_PRESS, ROMANIAN_DEADLIFT, DEAD_BUG]},
    "ab": {
        "dayA": [SQUAT, BENCH, ROW, LATERAL_RAISE, BICEP_CURL],
        "dayB": [ROMANIAN_DEADLIFT, SHOULDER_PRESS, PULLDOWN, LEG_PRESS, TRICEPS],
    },
    "upperLower": {
        "upper": [BENCH, ROW, SHOULDER_PRESS, PULLDOWN, BICEP_CURL, TRICEPS],
        "lower": [SQUAT, ROMANIAN_DEADLIFT, LEG_PRESS, LEG_CURL, CALF_RAISE],
    },
    "pushPullLegs": {
        "push": [BENCH, INCLINE_PRESS, SHOULDER_PRESS, LATERAL_RAISE, TRICEPS],
        "pull": [PULLDOWN, ROW, CABLE_ROW, FACE_PULL, BICEP_CURL],
        "legs": [SQUAT, ROMANIAN_DEADLIFT, LEG_PRESS, LEG_CURL, CALF_RAISE],
    },
}


@router.get("/programs/templates", response_model=list[TemplatePublic])
def list_templates(user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    names = {name for days in TEMPLATES.values() for items in days.values() for name, _, _ in items}
    # Ids differ between databases, so the names are turned into ids here, with one query
    ids = dict(session.exec(select(Exercise.name, Exercise.id).where(col(Exercise.name).in_(names))).all())
    return [
        TemplatePublic(key=key, days=[
            TemplateDayPublic(key=day, exercises=[
                TemplateExercisePublic(exercise_id=ids[name], sets=sets, reps=reps)
                for name, sets, reps in items
            ])
            for day, items in days.items()
        ])
        for key, days in TEMPLATES.items()
    ]
