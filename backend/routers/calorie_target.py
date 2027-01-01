"""Checks the calorie target against what really happened: how the weight changed while eating what was logged.

Only suggests. Nothing changes until the user says so."""

from datetime import date, datetime, time, timedelta, timezone
from statistics import linear_regression, mean

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, func, select

from auth import get_current_user
from calorie_check import WEEKLY_RATE, has_enough_data, kcal_change
from database import get_session
from models import BodyWeight, CalorieAnswer, FoodEntry, Profile, User
from routers.food import check_day
from routers.nutrition import (
    GOAL_SHARE, LOWEST_KCAL, UNDERWEIGHT_BMI, accepted_change, burned_in_a_day, change_beyond_limits, limits,
    round_to, work_out,
)
from routers.profiles import week_average
from schemas import CalorieCheck, CalorieReply

router = APIRouter()

# Older data is about a body and habits that may have changed
WINDOW_DAYS = 42
FIRST_CHECK_DAY = 28
KCAL_PER_KG = 7700
# A day with less than this share of the target was probably not logged to the end
LOGGED_SHARE = 0.5


def weighings_since(session: Session, user_id: int, since: date) -> list[tuple[date, float]]:
    rows = session.exec(
        select(BodyWeight)
        .where(BodyWeight.user_id == user_id, BodyWeight.measured_at >= datetime.combine(since, time(), timezone.utc))
        .order_by(col(BodyWeight.measured_at))
    )
    return [(row.measured_at.date(), row.weight_kg) for row in rows]


def eaten_per_day(session: Session, user_id: int, since: date, today: date) -> dict[date, float]:
    """The calories of each logged day. Today isn't over, so it isn't counted."""
    # The values of a food are for 100 grams
    kcal = func.sum(FoodEntry.kcal * FoodEntry.amount * FoodEntry.unit_grams / 100)
    rows = session.exec(
        select(FoodEntry.day, kcal)
        .where(FoodEntry.user_id == user_id, FoodEntry.day >= since, FoodEntry.day < today)
        .group_by(col(FoodEntry.day))
    )
    return dict(rows.all())


def check(session: Session, user_id: int, today: date) -> CalorieCheck:
    profile = session.get(Profile, user_id)
    weight_kg = week_average(session, user_id)
    if profile is None or weight_kg is None or None in (profile.birth_year, profile.height_cm):
        return CalorieCheck(status="off")
    target = work_out(profile, weight_kg, today.year, accepted_change(session, profile))
    # Without male or female the formula is a rough middle, too rough to correct
    if target.kcal is None or profile.sex not in LOWEST_KCAL or target.reason == "underweight":
        return CalorieCheck(status="off")

    # The last answer and the last change of plan start the count again
    last = session.exec(
        select(CalorieAnswer).where(CalorieAnswer.user_id == user_id).order_by(col(CalorieAnswer.day).desc()).limit(1)
    ).first()
    since = today - timedelta(days=WINDOW_DAYS)
    if last is not None:
        since = max(since, last.day + timedelta(days=1))
    since = max(since, profile.plan_since or since)
    can_undo = last is not None and last.day == today
    female = profile.sex == "female"

    weights = weighings_since(session, user_id, since)
    eaten = eaten_per_day(session, user_id, since, today)
    logged = {day: kcal for day, kcal in eaten.items() if kcal >= target.kcal * LOGGED_SHARE}
    # Day 1 is the first day with anything in it
    first = min([day for day, _ in weights] + list(logged), default=today)
    day_number = max((today - first).days, 0)
    over = (weights[-1][0] - weights[0][0]).days if weights else 0

    if not has_enough_data(day_number, len(weights), over, len(logged)):
        min_weighings, min_food_days = (4, 20) if day_number < WINDOW_DAYS else (6, 30)
        return CalorieCheck(
            status="waiting",
            days_left=max(FIRST_CHECK_DAY - day_number, 0),
            weighings_left=max(min_weighings - len(weights), 0),
            food_days_left=max(min_food_days - len(logged), 0),
            can_undo=can_undo,
            female=female,
        )

    # The line that fits the weighings best. Its slope is the change in kg per day
    slope = linear_regression([(day - first).days for day, _ in weights], [kg for _, kg in weights]).slope
    rate = slope * 7 / mean(kg for _, kg in weights)
    eaten_kcal = mean(logged.values())
    # What kept the weight as it was is what was eaten, minus what went into the change
    wanted = (eaten_kcal - KCAL_PER_KG * slope) * GOAL_SHARE[target.goal]
    burned = burned_in_a_day(profile, weight_kg, today.year - profile.birth_year)
    lowest, highest = (round_to(kcal, 50) for kcal in limits(profile.sex, target.goal, burned))
    unlimited = kcal_change(target.goal, rate, day_number, len(weights), wanted, target.kcal)
    limited = max(lowest, min(highest, wanted))
    change = kcal_change(target.goal, rate, day_number, len(weights), limited, target.kcal)
    if change < 0 and weight_kg / (profile.height_cm / 100) ** 2 < UNDERWEIGHT_BMI:
        change = 0
    # There would be a suggestion, and a limit is what stops it. Saying "on track" would be wrong
    limit = None
    if unlimited and not change:
        limit = "lowest" if unlimited < 0 else "highest"
    return CalorieCheck(
        status="proposal" if change else "on_track",
        change_kcal=change,
        limit=limit,
        new_kcal=target.kcal + change if change else None,
        since=first,
        weights=weights,
        rate=rate,
        wanted_rate=WEEKLY_RATE[target.goal],
        eaten_kcal=round(eaten_kcal),
        can_undo=can_undo,
        female=female,
    )


@router.get("/nutrition/calorie-check", response_model=CalorieCheck)
def read_check(today: date = Query(), user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    check_day(today)
    return check(session, user.id, today)


@router.post("/nutrition/calorie-check", response_model=CalorieCheck, responses={409: {"description": "Out of date"}})
def answer_check(
    reply: CalorieReply,
    today: date = Query(),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    check_day(today)
    user_id = user.id
    # Worked out again, so only the change that the server itself suggests can be saved
    current = check(session, user_id, today)
    if current.status != "proposal" or current.change_kcal != reply.change_kcal:
        raise HTTPException(status_code=409, detail="The suggestion changed, load it again")
    profile = session.get(Profile, user_id)
    # Saved so that the target moves by what was on the screen, also when a limit has moved since an earlier answer
    change = reply.change_kcal
    if reply.accepted:
        weight_kg = week_average(session, user_id)
        change -= change_beyond_limits(profile, weight_kg, today.year, accepted_change(session, profile))
    session.add(CalorieAnswer(
        user_id=user_id, day=today, change_kcal=change, accepted=reply.accepted,
        goal=profile.goal or "maintain", activity=profile.activity,
    ))
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(status_code=409, detail="Already answered today")
    return check(session, user_id, today)


@router.delete("/nutrition/calorie-check", response_model=CalorieCheck)
def undo_answer(today: date = Query(), user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    """Takes back the answer of today."""
    check_day(today)
    answer = session.exec(
        select(CalorieAnswer).where(CalorieAnswer.user_id == user.id, CalorieAnswer.day == today)
    ).first()
    if answer is not None:
        session.delete(answer)
        session.commit()
    return check(session, user.id, today)
