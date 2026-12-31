"""The made-up history of a demo: a trainee and a coach, with eight weeks behind them.

Every number and word here is invented. Nothing is copied from a real account."""

import random
from datetime import date, datetime, time, timedelta, timezone

from sqlmodel import Session, col, select

from models import (
    BodyWeight,
    CoachLink,
    CoachNote,
    Exercise,
    FoodEntry,
    Profile,
    Program,
    ProgramDay,
    ProgramExercise,
    StrengthGoal,
    User,
    WeightGoal,
    Workout,
    WorkoutSet,
)
from routers.food import load_foods
from routers.templates import TEMPLATES

WORKOUTS = 24
BENCH = "Barbell Bench Press - Medium Grip"

# The weight eight weeks ago, and how much is added every two weeks
WEIGHTS = {
    BENCH: (50, 2.5),
    "Incline Dumbbell Press": (16, 1),
    "Seated Dumbbell Press": (14, 1),
    "Side Lateral Raise": (7, 0.5),
    "Triceps Pushdown": (20, 2.5),
    "Wide-Grip Lat Pulldown": (45, 2.5),
    "Bent Over Barbell Row": (45, 2.5),
    "Seated Cable Rows": (40, 2.5),
    "Face Pull": (20, 1.25),
    "Barbell Curl": (25, 1.25),
    "Barbell Squat": (70, 5),
    "Romanian Deadlift": (60, 5),
    "Leg Press": (120, 10),
    "Lying Leg Curls": (30, 2.5),
    "Standing Calf Raises": (50, 5),
}

# (food key, grams) for one day of eating. The first two are breakfast
MEALS = [
    [("egg", 150), ("whole-wheat-bread", 90), ("cottage-cheese-5", 250),
     ("chicken-breast-roasted", 220), ("white-rice-cooked", 300), ("olive-oil", 14), ("banana", 120),
     ("pita-bread", 150), ("raw-tahini", 30), ("oats-dry", 50)],
    [("oats-dry", 70), ("milk-3", 300), ("plain-yogurt-3", 200),
     ("tuna-in-water-drained", 160), ("pita-bread", 150), ("raw-tahini", 30), ("apple", 180),
     ("chicken-breast-roasted", 150), ("white-rice-cooked", 300), ("egg", 150), ("olive-oil", 14)],
]
BREAKFAST = 2

TEXTS = {
    "he": {
        "program": "דחיפה, משיכה, רגליים",
        "days": {"push": "דחיפה", "pull": "משיכה", "legs": "רגליים"},
        "general": "התקדמות יפה בלחיצת החזה. השבוע להקפיד על ירידה איטית.",
        "last": "אימון טוב. בסט האחרון אפשר להוסיף חזרה.",
    },
    "en": {
        "program": "Push, Pull, Legs",
        "days": {"push": "Push", "pull": "Pull", "legs": "Legs"},
        "general": "Nice progress on the bench press. This week, lower the bar slowly.",
        "last": "Good workout. You can add a rep on the last set.",
    },
}


def fill_demo(session: Session, trainee: User, coach: User, language: str, today: date) -> None:
    """Adds the history of one demo pair. The caller commits."""
    # The same numbers every time, so every visitor sees the same story
    rng = random.Random(1)
    words = TEXTS[language]
    now = datetime.now(timezone.utc)
    joined = now - timedelta(weeks=9)
    session.add(CoachLink(
        coach_id=coach.id, trainee_id=trainee.id, created_at=joined, accepted_at=joined, goals_shared_at=joined,
    ))

    days = TEMPLATES["pushPullLegs"]
    names = {name for items in days.values() for name, _, _ in items}
    ids = dict(session.exec(select(Exercise.name, Exercise.id).where(col(Exercise.name).in_(names))).all())

    program = Program(trainee_id=trainee.id, coach_id=coach.id, name=words["program"], created_at=joined)
    session.add(program)
    session.flush()
    plan_days = [ProgramDay(program_id=program.id, position=i, name=words["days"][key]) for i, key in enumerate(days)]
    session.add_all(plan_days)
    session.flush()
    session.add_all(
        ProgramExercise(
            day_id=day.id, position=position, exercise_id=ids[name], sets=sets, reps=reps, reps_max=reps + 2,
        )
        for day, items in zip(plan_days, days.values())
        for position, (name, sets, reps) in enumerate(items)
    )

    # Three workouts a week, the newest one yesterday, so today is free for the visitor
    back, starts = 1, []
    for i in range(WORKOUTS):
        starts.append(datetime.combine(today - timedelta(days=back), time(15), timezone.utc))
        back += (2, 2, 3)[i % 3]
    starts.reverse()
    workouts = [
        Workout(
            user_id=trainee.id, started_at=start, ended_at=start + timedelta(minutes=55),
            program_day_id=plan_days[i % len(plan_days)].id,
        )
        for i, start in enumerate(starts)
    ]
    session.add_all(workouts)
    session.flush()

    best: dict[str, tuple[float, int]] = {}
    for i, workout in enumerate(workouts):
        fortnights = i // 6
        items = list(days.values())[i % len(days)]
        minute = 0
        for name, sets, reps in items:
            start_kg, step = WEIGHTS[name]
            kg = start_kg + step * fortnights
            for number in range(sets):
                done = reps + 2 - number + (i // len(days)) % 2 - rng.randint(0, 1)
                record = name in best and (kg, done) > best[name]
                best[name] = max(best.get(name, (kg, done)), (kg, done))
                minute += 3
                session.add(WorkoutSet(
                    user_id=trainee.id, workout_id=workout.id, exercise_id=ids[name], weight_kg=kg, reps=done,
                    is_record=record, created_at=workout.started_at + timedelta(minutes=minute),
                ))

    session.add(CoachNote(
        trainee_id=trainee.id, coach_id=coach.id, text=words["last"], workout_id=workouts[-1].id,
        created_at=now - timedelta(hours=12),
    ))
    session.add(CoachNote(
        trainee_id=trainee.id, coach_id=coach.id, text=words["general"],
        created_at=now - timedelta(days=4), read_at=now - timedelta(days=3),
    ))

    # A cut that goes too slowly, so the app has a new calorie target to suggest
    session.add(Profile(
        user_id=trainee.id, birth_year=2000, height_cm=180, sex="male", goal="cut", activity="low_active",
    ))
    for days_back in range(56, 0, -2):
        kg = 80 - (56 - days_back) * 0.1 / 7 + rng.uniform(-0.3, 0.3)
        session.add(BodyWeight(
            user_id=trainee.id, weight_kg=round(kg, 1),
            measured_at=datetime.combine(today - timedelta(days=days_back), time(5), timezone.utc),
        ))
    session.add(WeightGoal(user_id=trainee.id, start_kg=80, target_kg=76))
    bench_kg = best[BENCH][0]
    session.add(StrengthGoal(user_id=trainee.id, exercise_id=ids[BENCH], start_kg=50, target_kg=bench_kg + 10))

    foods = load_foods()
    for days_back in range(42, -1, -1):
        # One day in seven wasn't logged, like real life
        if days_back and days_back % 7 == 0:
            continue
        day = today - timedelta(days=days_back)
        meal = MEALS[days_back % len(MEALS)]
        # Today only breakfast, so there is something left to add
        for key, grams in meal if days_back else meal[:BREAKFAST]:
            food = foods[key]
            values = ("kcal", "protein_g", "carbs_g", "fat_g", "saturated_fat_g", "sugars_g", "fiber_g", "sodium_mg")
            session.add(FoodEntry(
                user_id=trainee.id, day=day, food_key=key, name=food[f"name_{language}"],
                amount=grams, unit="gram", unit_grams=1, **{field: food.get(field) for field in values},
                created_at=datetime.combine(day, time(9), timezone.utc),
            ))
