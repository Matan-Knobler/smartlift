from sqlmodel import Session, select

from models import Exercise

# A few exercises to build and test with. The full library will replace these when it's imported
STARTER_EXERCISES = [
    {"name": "Barbell Squat", "name_he": "סקוואט עם מוט", "primary_muscle": "quadriceps", "equipment": "barbell"},
    {"name": "Barbell Bench Press", "name_he": "לחיצת חזה עם מוט", "primary_muscle": "chest", "equipment": "barbell"},
    {"name": "Barbell Deadlift", "name_he": "דדליפט", "primary_muscle": "hamstrings", "equipment": "barbell"},
    {"name": "Pull-up", "name_he": "מתח", "primary_muscle": "lats", "equipment": "body only"},
    {"name": "Overhead Press", "name_he": "לחיצת כתפיים", "primary_muscle": "shoulders", "equipment": "barbell"},
    {"name": "Dumbbell Biceps Curl", "name_he": None, "primary_muscle": "biceps", "equipment": "dumbbell"},
]

def seed_exercises(session: Session) -> None:
    """Fill the exercise table on first start. Skipped when it already has rows, so restarts don't add duplicates."""
    if session.exec(select(Exercise)).first() is not None:
        return
    for exercise in STARTER_EXERCISES:
        session.add(Exercise(**exercise))
    session.commit()