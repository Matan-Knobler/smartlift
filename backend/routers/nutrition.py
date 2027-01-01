"""How much to eat in a day: calories, protein and carbs, worked out from the profile.

An estimate and not medical advice. The numbers are worked out again on every request, so they always fit the latest weight. What the user decides
is saved: goal and activity in the profile, and the answers to a suggested change (calorie_target.py)."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlmodel import Session, select

from auth import get_current_user
from database import get_session
from models import CalorieAnswer, Profile, User
from routers.profiles import week_average
from schemas import NutritionTargets

router = APIRouter()

# What the body burns in a day, in kcal: start - per_year * age + per_cm * height + per_kg * weight.
# The official equations of the US and Canada, built on measurements of whole days (Dietary Reference Intakes
# for Energy, 2023, table S-1). For ages 19 and up. A typical miss is 339 kcal for a man and 246 for a woman
PER_YEAR = {"male": 10.83, "female": 7.01}
BURNED = {
    "male": {
        "inactive": (753.07, 6.50, 14.10),
        "low_active": (581.47, 8.30, 14.94),
        "active": (1004.82, 6.52, 15.91),
        "very_active": (-517.88, 15.61, 19.11),
    },
    "female": {
        "inactive": (584.90, 5.72, 11.71),
        "low_active": (575.77, 6.60, 12.14),
        "active": (710.25, 6.54, 12.34),
        "very_active": (511.83, 9.07, 12.56),
    },
}
USUAL_ACTIVITY = "low_active"

# Compared with what the body burns. A bigger surplus adds mostly fat, and a bigger deficit costs muscle
GOAL_SHARE = {"bulk": 1.10, "cut": 0.85, "maintain": 1.0}
PROTEIN_G_PER_KG = {"bulk": 1.6, "cut": 2.0, "maintain": 1.6}
MINOR_PROTEIN_G_PER_KG = 1.5

# Inside the 15% to 30% that the WHO advises. The carbs get what is left after the protein and this
FAT_SHARE = 0.25
KCAL_PER_G = {"protein": 4, "carbs": 4}

# The bottom of what is prescribed for losing weight (AHA/ACC/TOS 2013). Without a sex, the higher one
LOWEST_KCAL = {"male": 1500, "female": 1200}
UNDERWEIGHT_BMI = 18.5
# The accepted changes add up, so they have limits, as shares of what the body burns: never a target below
# this share, and never more than this much above what the goal gives. Our own choice, not a medical guideline.
# The formula misses by about 11%, so there is room to correct it
LOWEST_SHARE = 0.75
MOST_ADDED_SHARE = 0.15
# Protein is for muscle and not for fat, so above this BMI more weight doesn't ask for more protein
PROTEIN_BMI = 30


def round_to(value: float, step: int) -> int:
    """The estimate isn't exact, so it shouldn't look exact."""
    return round(value / step) * step


def burned_in_a_day(profile: Profile, weight_kg: float, age: int) -> float:
    """What keeps the weight as it is. Without male or female, the middle between the two."""
    sexes = [profile.sex] if profile.sex in BURNED else list(BURNED)
    results = []
    for sex in sexes:
        start, per_cm, per_kg = BURNED[sex][profile.activity or USUAL_ACTIVITY]
        results.append(start - PER_YEAR[sex] * age + per_cm * profile.height_cm + per_kg * weight_kg)
    return sum(results) / len(results)


def limits(sex: str | None, goal: str, burned: float) -> tuple[float, float]:
    """The lowest and the highest target there can be, before rounding."""
    # Someone small and old may burn less than the lowest, and a cut shouldn't make them gain
    lowest = min(max(LOWEST_KCAL.get(sex, LOWEST_KCAL["male"]), burned * LOWEST_SHARE), burned)
    return lowest, burned * (GOAL_SHARE[goal] + MOST_ADDED_SHARE)


def work_out(profile: Profile, weight_kg: float, this_year: int, adjust: int = 0) -> NutritionTargets:
    """The targets for a profile that has a birth year and a height."""
    height_m = profile.height_cm / 100
    age = this_year - profile.birth_year
    protein_kg = min(weight_kg, PROTEIN_BMI * height_m**2)
    # The equations are for adults. Only the year is known, so someone who turns 18 this year may still be 17
    if age <= 18:
        protein_g = round_to(protein_kg * MINOR_PROTEIN_G_PER_KG, 5)
        return NutritionTargets(goal="maintain", reason="minor", protein_g=protein_g)

    goal = profile.goal or "maintain"
    reason = None
    if goal == "cut" and weight_kg / height_m**2 < UNDERWEIGHT_BMI:
        goal, reason = "maintain", "underweight"

    burned = burned_in_a_day(profile, weight_kg, age)
    lowest, highest = limits(profile.sex, goal, burned)
    # adjust: what the user accepted after seeing how the weight really changed
    kcal = min(burned * GOAL_SHARE[goal] + adjust, highest)
    if kcal < lowest:
        kcal, reason = lowest, "lowest"

    # From the rounded numbers, so what the screen shows adds up
    kcal = round_to(kcal, 50)
    protein_g = round_to(protein_kg * PROTEIN_G_PER_KG[goal], 5)
    carbs_kcal = kcal * (1 - FAT_SHARE) - protein_g * KCAL_PER_G["protein"]

    return NutritionTargets(
        goal=goal,
        reason=reason,
        kcal=kcal,
        burned_kcal=round_to(burned, 50),
        protein_g=protein_g,
        carbs_g=round_to(max(carbs_kcal, 0) / KCAL_PER_G["carbs"], 5),
        guessed=[field for field in ("sex", "activity") if getattr(profile, field) is None],
    )


def change_beyond_limits(profile: Profile, weight_kg: float, this_year: int, adjust: int) -> int:
    """How much of the accepted changes does nothing because of the limits, which move with the weight."""
    burned = burned_in_a_day(profile, weight_kg, this_year - profile.birth_year)
    goal = profile.goal or "maintain"
    lowest, highest = limits(profile.sex, goal, burned)
    start = burned * GOAL_SHARE[goal]
    return adjust - round(max(lowest - start, min(highest - start, adjust)))


def accepted_change(session: Session, profile: Profile) -> int:
    """The accepted changes of the calorie target, added up. Only those for the goal and activity of today."""
    answers = session.exec(select(CalorieAnswer).where(CalorieAnswer.user_id == profile.user_id))
    plan = (profile.goal or "maintain", profile.activity)
    return sum(a.change_kcal for a in answers if a.accepted and (a.goal, a.activity) == plan)


@router.get("/nutrition/targets", response_model=NutritionTargets)
def read_targets(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """The user's own targets, or which details are missing to work them out."""
    profile = session.get(Profile, user.id) or Profile(user_id=user.id)
    weight_kg = week_average(session, user.id)
    needs = [field for field in ("birth_year", "height_cm") if getattr(profile, field) is None]
    if weight_kg is None:
        needs.append("weight_kg")
    if needs:
        return NutritionTargets(needs=needs)
    return work_out(profile, weight_kg, datetime.now(timezone.utc).year, accepted_change(session, profile))
