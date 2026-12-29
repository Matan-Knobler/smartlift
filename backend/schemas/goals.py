"""Weight and strength goals."""

from datetime import datetime

from pydantic import BaseModel, Field, field_validator

from schemas.common import Input


class WeightGoalIn(Input):
    """The body weight to aim for. The same limits as the weight in the profile."""

    target_kg: float = Field(ge=30, le=300, allow_inf_nan=False)


class StrengthGoalIn(Input):
    """The weight to aim to lift. The same limits and rounding as the weight of a set."""

    target_kg: float = Field(gt=0, le=600, allow_inf_nan=False)

    @field_validator("target_kg")
    @classmethod
    def round_weight(cls, value: float) -> float:
        return max(0.25, round(value * 4) / 4)


class WeightGoalPublic(BaseModel):
    start_kg: float | None
    target_kg: float
    achieved_at: datetime | None


class StrengthGoalPublic(BaseModel):
    exercise_id: int
    start_kg: float | None
    target_kg: float
    achieved_at: datetime | None


class StrengthProgress(StrengthGoalPublic):
    # The heaviest set so far, without warm-ups. None if the exercise was never trained
    best_kg: float | None


class BestLift(BaseModel):
    best_kg: float | None


class GoalsPublic(BaseModel):
    weight: WeightGoalPublic | None
    strength: list[StrengthProgress]
