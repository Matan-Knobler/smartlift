"""The profile, weighing and nutrition targets."""

from datetime import date, datetime, timezone
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field

from schemas.common import Input, NO_NUL, TextInput

Sex = Literal["male", "female", "non_binary", "undisclosed"]


Goal = Literal["bulk", "cut", "maintain"]


Activity = Literal["inactive", "low_active", "active", "very_active"]


# Signing up is allowed from this age
MIN_AGE = 14


def check_old_enough(birth_year: int) -> int:
    """Only the year is known, so whoever turns 14 this year is let in. Worked out on every request,
    because a year written in the code is wrong a year later."""
    if birth_year > datetime.now(timezone.utc).year - MIN_AGE:
        raise ValueError(f"Must be at least {MIN_AGE} years old")
    return birth_year


BirthYear = Annotated[int, Field(ge=1920), AfterValidator(check_old_enough)]


class ProfileIn(TextInput):
    """What the profile form sends. Everything is optional, and there is no user id: that comes from the token."""

    name: str | None = Field(default=None, max_length=40, pattern=NO_NUL)
    birth_year: BirthYear | None = None
    # "undisclosed" is an answer too: the user was asked and chose not to say
    sex: Sex | None = None
    height_cm: int | None = Field(default=None, ge=100, le=250)
    weight_kg: float | None = Field(default=None, ge=30, le=300, allow_inf_nan=False)
    goal: Goal | None = None
    activity: Activity | None = None


class ProfilePublic(BaseModel):
    """The saved profile, with the latest weight. Its own list of fields, so a new field in the form
    isn't sent back by accident."""

    name: str | None = None
    birth_year: int | None = None
    sex: Sex | None = None
    height_cm: int | None = None
    weight_kg: float | None = None
    goal: Goal | None = None
    activity: Activity | None = None


class ProfileSaved(ProfilePublic):
    """The answer to saving: the profile, and whether this weight is what reached the weight goal."""

    weight_goal_reached: bool


class WeighingIn(Input):
    """One weighing. The same limits as the weight in the profile."""

    weight_kg: float = Field(ge=30, le=300, allow_inf_nan=False)


class WeighingSaved(WeighingIn):
    weight_goal_reached: bool


class CalorieCheck(BaseModel):
    """Where the check of the calorie target stands, worked out from the weighings and the food log."""

    # off: not for this user. waiting: too early or not enough data. on_track: nothing to change
    status: Literal["off", "waiting", "on_track", "proposal"]
    # What is still missing while waiting
    days_left: int = 0
    weighings_left: int = 0
    food_days_left: int = 0
    # The suggested change and the target after it
    change_kcal: int = 0
    new_kcal: int | None = None
    # No suggestion because the target is already as low, or as high, as we go
    limit: Literal["lowest", "highest"] | None = None
    # What the answer is based on, for "how did we work it out". Rates are shares of body weight per week
    since: date | None = None
    weights: list[tuple[date, float]] = []
    rate: float | None = None
    wanted_rate: tuple[float, float] | None = None
    eaten_kcal: int | None = None
    # An answer of today can be taken back
    can_undo: bool = False
    # Hebrew speaks to a woman in other words
    female: bool = False


class CalorieReply(Input):
    """"Update" or "keep", to the change that was on the screen."""

    accepted: bool
    change_kcal: int


class NutritionTargets(BaseModel):
    """What to eat in a day. When needs isn't empty, everything else is."""

    # The details that are missing
    needs: list[Literal["birth_year", "height_cm", "weight_kg"]] = []
    # The goal the numbers are for. reason says why it isn't the one in the profile, or why kcal isn't what the goal gives
    goal: Goal | None = None
    reason: Literal["minor", "underweight", "lowest"] | None = None
    # Empty for a minor, like burned_kcal
    kcal: int | None = None
    # About what the body burns in a day
    burned_kcal: int | None = None
    protein_g: int | None = None
    # What is left of the calories after the protein and the fat
    carbs_g: int | None = None
    # Left empty in the profile, so something usual was used instead
    guessed: list[Literal["sex", "activity"]] = []
