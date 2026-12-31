"""Fills a LOCAL database with made-up weighings and food, to show the calorie check.

Usage: python demo_calories.py demo@example.com [days]
The user signs up in the app first, so no password is ever written here."""

import random
import sys
from datetime import date, datetime, time, timedelta, timezone

from sqlmodel import Session, delete, select

from database import engine
from models import BodyWeight, CalorieAnswer, FoodEntry, Profile, User


def main(email: str, days: int = 42):
    # Made-up data must never reach the real database in the cloud
    if engine.url.get_backend_name() != "sqlite":
        sys.exit("Only for the local SQLite database")
    # The same numbers on every run
    rng = random.Random(1)
    today = date.today()
    with Session(engine) as session:
        user = session.exec(select(User).where(User.email == email)).first()
        if user is None:
            sys.exit("No such user. Sign up in the app first")
        for model in (BodyWeight, FoodEntry, CalorieAnswer):
            session.exec(delete(model).where(model.user_id == user.id))

        profile = session.get(Profile, user.id) or Profile(user_id=user.id)
        profile.birth_year, profile.height_cm, profile.sex = 2000, 180, "male"
        profile.goal, profile.activity, profile.plan_since = "cut", "low_active", None
        session.add(profile)

        for back in range(days, 0, -1):
            day = today - timedelta(days=back)
            # Loses 0.1 kg a week, much slower than a cut should, and the scale jumps from day to day
            if back % 2 == 0:
                kg = 80 - (days - back) * 0.1 / 7 + rng.uniform(-0.3, 0.3)
                moment = datetime.combine(day, time(7), timezone.utc)
                session.add(BodyWeight(user_id=user.id, weight_kg=round(kg, 1), measured_at=moment))
            # One day in seven wasn't logged
            if back % 7 != 0:
                session.add(FoodEntry(
                    user_id=user.id, day=day, name="יום אכילה (הדגמה)", unit="gram",
                    amount=rng.randint(2300, 2600), unit_grams=1,
                    kcal=100, protein_g=6, carbs_g=12, fat_g=3, created_at=datetime.combine(day, time(19), timezone.utc),
                ))
        session.commit()
    print(f"Added {days} days for {email}")


if __name__ == "__main__":
    main(sys.argv[1], *map(int, sys.argv[2:3]))
