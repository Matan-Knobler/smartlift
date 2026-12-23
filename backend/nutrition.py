"""How much to eat in a day: calories and protein, worked out from the profile.

An estimate and not medical advice. Nothing here is saved: the numbers are worked out again on every request,
so they always fit the latest weight. What the user decides (goal, activity) is saved in the profile."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlmodel import Session

from auth import get_current_user
from database import get_session
from models import Profile, User
from profiles import week_average
from schemas import NutritionTargets

router = APIRouter()

# What the body burns in a day compared with full rest. The ranges are from FAO/WHO/UNU 2004, table 5.3:
# 1.40-1.69 for a day of sitting, and an hour of exercise every day takes 1.55 up to 1.75
ACTIVITY = {"low": 1.5, "medium": 1.65, "high": 1.85}
USUAL_ACTIVITY = "medium"

# Mifflin-St Jeor: the last number in the formula. Anyone else gets the middle of the two
SEX_KCAL = {"male": 5, "female": -161}
MIDDLE_KCAL = -78

# Compared with what the body burns. A bigger surplus adds mostly fat, and a bigger deficit costs muscle
GOAL_SHARE = {"bulk": 1.10, "cut": 0.85, "maintain": 1.0}
PROTEIN_G_PER_KG = {"bulk": 1.6, "cut": 2.0, "maintain": 1.6}

# Never less than this, whatever the formula says
LOWEST_KCAL = 1200
UNDERWEIGHT_BMI = 18.5
# Protein is for muscle and not for fat, so above this BMI more weight doesn't ask for more protein
PROTEIN_BMI = 30


def round_to(value: float, step: int) -> int:
    """The estimate isn't exact, so it shouldn't look exact."""
    return round(value / step) * step


def work_out(profile: Profile, weight_kg: float, this_year: int) -> NutritionTargets:
    """The targets for a profile that has a birth year and a height."""
    height_m = profile.height_cm / 100
    bmi = weight_kg / height_m**2
    age = this_year - profile.birth_year
    goal = profile.goal or "maintain"
    reason = None
    # Only the year is known, so someone who turns 18 this year may still be 17
    if age <= 18:
        goal, reason = "maintain", "minor"
    elif goal == "cut" and bmi < UNDERWEIGHT_BMI:
        goal, reason = "maintain", "underweight"

    protein_kg = min(weight_kg, PROTEIN_BMI * height_m**2)
    targets = NutritionTargets(goal=goal, reason=reason, protein_g=round_to(protein_kg * PROTEIN_G_PER_KG[goal], 5))
    if reason == "minor":
        # The formula was built on adults
        return targets

    at_rest = 10 * weight_kg + 6.25 * profile.height_cm - 5 * age + SEX_KCAL.get(profile.sex, MIDDLE_KCAL)
    burned = at_rest * ACTIVITY[profile.activity or USUAL_ACTIVITY]
    targets.burned_kcal = round_to(burned, 50)
    targets.kcal = round_to(burned * GOAL_SHARE[goal], 50)
    if targets.kcal < LOWEST_KCAL:
        targets.kcal, targets.reason = LOWEST_KCAL, "lowest"
    targets.guessed = [field for field in ("sex", "activity") if getattr(profile, field) is None]
    return targets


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
    return work_out(profile, weight_kg, datetime.now(timezone.utc).year)
