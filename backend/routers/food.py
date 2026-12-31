"""What a user ate: the list of foods, products typed in from a package, and the log of each day.

Private to the user. A coach has no way in here."""

import json
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path as FilePath

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Response
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, func, select, update

import barcode
from auth import get_current_user, refuse_demo
from database import MAX_ID, get_session
from routers.exercises import LIBRARY_CACHE
from limits import BARCODE_SCANS_PER_USER_PER_DAY, FOOD_ENTRIES_PER_DAY, USER_FOODS_PER_DAY, Quota, check_daily_limit
from models import FoodEntry, FoodValues, User, UserFood
from schemas.food import BARCODE
from schemas import BarcodeProduct, FoodAmount, FoodEntryIn, FoodEntryPublic, FoodHabit, FoodPublic, NewUserFood, OwnFoodPublic, UserFoodIn

router = APIRouter()

NOT_FOUND = {404: {"description": "Not found"}}

# From the national nutrient database of the Israeli Ministry of Health (data.gov.il), compared with official databases
# of other countries. Where it didn't agree with them, the values are from USDA. "source" in each line says which one
FOODS_PATH = FilePath(__file__).parent.parent / "data" / "foods.json"

VALUES = tuple(FoodValues.model_fields)
# How far back a day can still change
DAYS_BACK = 7
RECENT = 20
# After a food was eaten on this many days, what the user really adds to it replaces the fixed list
HABIT_DAYS = 3
# Added this soon after a food, it belongs to the same meal
SAME_MEAL = timedelta(minutes=10)
HABIT_ENTRIES = 1000
MOST_TOGETHER = 3


@lru_cache
def load_foods() -> dict[str, dict]:
    """Key -> food. Read once: the file never changes while the server runs."""
    with open(FOODS_PATH, encoding="utf-8") as file:
        return {food["key"]: food for food in json.load(file)}


# In the code and not in the database: a better value only needs a change in the file, and the browser searches the
# whole list by itself, so typing never waits for the server
@router.get("/foods", response_model=list[FoodPublic])
def read_foods(response: Response, user: User = Depends(get_current_user)):
    response.headers["Cache-Control"] = LIBRARY_CACHE
    return list(load_foods().values())


scans = Quota(BARCODE_SCANS_PER_USER_PER_DAY, 24 * 60 * 60)


# A plain function and not async: waiting for the other site then happens in its own thread, not in everyone's way
@router.get("/foods/barcode/{code}", response_model=BarcodeProduct,
            responses={404: {"description": "Not found"}, 429: {"description": "Too many today"}, 503: {"description": "No answer"}})
def read_barcode(code: str = Path(pattern=BARCODE), user: User = Depends(get_current_user)):
    refuse_demo(user)
    if not scans.take(user.id):
        raise HTTPException(status_code=429, detail="Daily limit reached, try again tomorrow")
    try:
        product = barcode.look_up(code)
    except barcode.Unavailable:
        raise HTTPException(status_code=503, detail="Product database did not answer")
    if product is None:
        raise HTTPException(status_code=404, detail="Not found")
    return product


def get_own(session: Session, model, user: User, row_id: int):
    """The user's row. Someone else's gets the same 404 as a missing one, so ids can't be probed."""
    row = session.get(model, row_id)
    if row is None or row.user_id != user.id:
        raise HTTPException(status_code=404, detail="Not found")
    return row


@router.get("/foods/mine", response_model=list[OwnFoodPublic])
def read_my_foods(user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    return session.exec(select(UserFood).where(UserFood.user_id == user.id).order_by(col(UserFood.id).desc())).all()


@router.post("/foods/mine", status_code=201, response_model=OwnFoodPublic)
def create_my_food(
    data: NewUserFood,
    response: Response,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    if data.client_id is not None:
        saved = session.exec(
            select(UserFood).where(UserFood.user_id == user.id, UserFood.client_id == data.client_id)
        ).first()
        if saved is not None:
            # Saved before, and only the answer was lost. The form may have changed since, so its last values stay
            response.status_code = 200
            saved.sqlmodel_update(data.model_dump())
            session.add(saved)
            session.commit()
            session.refresh(saved)
            return saved
    check_daily_limit(session, UserFood, UserFood.user_id == user.id, limit=USER_FOODS_PER_DAY)
    food = UserFood(**data.model_dump(), user_id=user.id, created_at=datetime.now(timezone.utc))
    session.add(food)
    try:
        session.commit()
    except IntegrityError:
        # The same form twice at the same moment. Trying again finds the one that was saved
        session.rollback()
        raise HTTPException(status_code=409, detail="Could not save, try again")
    session.refresh(food)
    return food


@router.put("/foods/mine/{food_id}", response_model=OwnFoodPublic, responses=NOT_FOUND)
def update_my_food(
    data: UserFoodIn,
    food_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Fixes a product, and also what was eaten of it on the days that can still change. Older days stay as they were."""
    food = get_own(session, UserFood, user, food_id)
    food.sqlmodel_update(data.model_dump())
    session.add(food)
    eaten = select(FoodEntry).where(FoodEntry.user_food_id == food.id, FoodEntry.day >= first_open_day())
    for entry in session.exec(eaten):
        entry.sqlmodel_update({field: getattr(food, field) for field in ("name", *VALUES)})
        if entry.unit == "unit" and food.unit_grams is not None:
            entry.unit_grams = food.unit_grams
        session.add(entry)
    session.commit()
    session.refresh(food)
    return food


@router.delete("/foods/mine/{food_id}", status_code=204, responses=NOT_FOUND)
def delete_my_food(
    food_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Deletes a product. The days it was eaten on stay, because each entry has its own name and values."""
    food = get_own(session, UserFood, user, food_id)
    session.exec(update(FoodEntry).where(col(FoodEntry.user_food_id) == food.id).values(user_food_id=None))
    session.delete(food)
    session.commit()


def first_open_day() -> date:
    """The oldest day that can still change. The server doesn't know the user's time zone, so there is a day to spare."""
    return datetime.now(timezone.utc).date() - timedelta(days=DAYS_BACK + 1)


def check_day(day: date) -> None:
    if not first_open_day() <= day <= datetime.now(timezone.utc).date() + timedelta(days=1):
        raise HTTPException(status_code=422, detail="This day can't be changed")


def units_of(session: Session, user: User, food_key: str | None, user_food_id: int | None) -> tuple[dict, dict[str, float]]:
    """The food, and what each of its units weighs."""
    if user_food_id is not None:
        food = get_own(session, UserFood, user, user_food_id).model_dump()
        units = {} if food["unit_grams"] is None else {"unit": food["unit_grams"]}
        return food, {"gram": 1, **units}
    food = load_foods().get(food_key)
    if food is None:
        raise HTTPException(status_code=404, detail="Not found")
    return {**food, "name": food["name_he"]}, {"gram": 1, **{unit["unit"]: unit["grams"] for unit in food["units"]}}


def weight_of(units: dict[str, float], data: FoodAmount) -> float:
    if data.unit not in units:
        raise HTTPException(status_code=422, detail="This food has no such unit")
    # 5000 is a limit for grams, and far too much for cups
    if data.amount * units[data.unit] > 5000:
        raise HTTPException(status_code=422, detail="Too much")
    return units[data.unit]


@router.get("/food-log", response_model=list[FoodEntryPublic])
def read_day(
    day: date = Query(),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return session.exec(
        select(FoodEntry).where(FoodEntry.user_id == user.id, FoodEntry.day == day).order_by(col(FoodEntry.id))
    ).all()


@router.get("/food-log/recent", response_model=list[FoodEntryPublic])
def read_recent(user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    """The last foods, each one once with its last amount, so eating the same again is one tap."""
    newest = (
        select(func.max(FoodEntry.id))
        .where(FoodEntry.user_id == user.id)
        # A deleted product can't be added again
        .where(col(FoodEntry.food_key).is_not(None) | col(FoodEntry.user_food_id).is_not(None))
        .group_by(col(FoodEntry.food_key), col(FoodEntry.user_food_id))
    )
    entries = select(FoodEntry).where(col(FoodEntry.id).in_(newest)).order_by(col(FoodEntry.id).desc()).limit(RECENT)
    # Neither can a food that has left the list
    return [entry for entry in session.exec(entries) if entry.food_key is None or entry.food_key in load_foods()]


@router.get("/food-log/habits", response_model=list[FoodHabit])
def read_habits(user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    """For each food eaten on enough days: what was added right after it on at least half of them."""
    latest = select(FoodEntry).where(FoodEntry.user_id == user.id).order_by(col(FoodEntry.id).desc()).limit(HABIT_ENTRIES)
    by_day: dict[date, list[FoodEntry]] = defaultdict(list)
    for entry in reversed(session.exec(latest).all()):
        # A deleted product, or a food that left the list, can't be added again
        if entry.user_food_id is not None or entry.food_key in load_foods():
            by_day[entry.day].append(entry)

    def food_of(entry: FoodEntry) -> tuple[str | None, int | None]:
        return entry.food_key, entry.user_food_id

    days: Counter = Counter()
    # food -> what came after it -> on how many days
    after: dict[tuple, Counter] = defaultdict(Counter)
    last: dict[tuple, FoodEntry] = {}
    for entries in by_day.values():
        days.update({food_of(entry) for entry in entries})
        # A set, so a second coffee on the same day doesn't count twice
        after_today = {
            (food_of(entry), food_of(later))
            for place, entry in enumerate(entries)
            for later in entries[place + 1:]
            if food_of(later) != food_of(entry) and later.created_at - entry.created_at <= SAME_MEAL
        }
        for food, added in after_today:
            after[food][added] += 1
        for entry in entries:
            if food_of(entry) not in last or last[food_of(entry)].id < entry.id:
                last[food_of(entry)] = entry

    return [
        {
            "food_key": food[0],
            "user_food_id": food[1],
            "goes_with": [last[added] for added, times in after[food].most_common(MOST_TOGETHER) if times * 2 >= count],
        }
        for food, count in days.items()
        if count >= HABIT_DAYS
    ]


def find_by_client_id(session: Session, user_id: int, client_id: str | None) -> FoodEntry | None:
    if client_id is None:
        return None
    return session.exec(
        select(FoodEntry).where(FoodEntry.user_id == user_id, FoodEntry.client_id == client_id)
    ).first()


@router.post("/food-log", status_code=201, response_model=FoodEntryPublic, responses=NOT_FOUND)
def add_entry(
    data: FoodEntryIn,
    response: Response,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    user_id = user.id
    # The same tap sent again after a lost answer: the entry that was saved the first time
    already_saved = find_by_client_id(session, user_id, data.client_id)
    if already_saved is not None:
        response.status_code = 200
        return already_saved
    check_day(data.day)
    food, units = units_of(session, user, data.food_key, data.user_food_id)
    unit_grams = weight_of(units, data)
    check_daily_limit(session, FoodEntry, FoodEntry.user_id == user_id, limit=FOOD_ENTRIES_PER_DAY)
    entry = FoodEntry(
        **data.model_dump(),
        **{field: food[field] for field in VALUES},
        name=food["name"],
        unit_grams=unit_grams,
        user_id=user_id,
        created_at=datetime.now(timezone.utc),
    )
    session.add(entry)
    try:
        session.commit()
    except IntegrityError:
        # Two of the same tap at the same moment: the other one won
        session.rollback()
        winner = find_by_client_id(session, user_id, data.client_id)
        if winner is None:
            raise HTTPException(status_code=409, detail="Could not save, try again")
        response.status_code = 200
        return winner
    session.refresh(entry)
    return entry


@router.patch("/food-log/{entry_id}", response_model=FoodEntryPublic, responses=NOT_FOUND)
def change_amount(
    data: FoodAmount,
    entry_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    entry = get_own(session, FoodEntry, user, entry_id)
    check_day(entry.day)
    units = {"gram": 1}
    if entry.user_food_id is not None or entry.food_key in load_foods():
        _, units = units_of(session, user, entry.food_key, entry.user_food_id)
    # The unit it was saved with keeps its weight, even if the food changed or is gone
    units[entry.unit] = entry.unit_grams
    entry.unit_grams = weight_of(units, data)
    entry.amount, entry.unit = data.amount, data.unit
    session.add(entry)
    session.commit()
    session.refresh(entry)
    return entry


@router.delete("/food-log/{entry_id}", status_code=204, responses=NOT_FOUND)
def delete_entry(
    entry_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    entry = get_own(session, FoodEntry, user, entry_id)
    check_day(entry.day)
    session.delete(entry)
    session.commit()
