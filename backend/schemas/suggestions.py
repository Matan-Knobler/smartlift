"""What the app offers during a workout."""

from typing import Literal

from pydantic import BaseModel


class Ready(BaseModel):
    """"Ready to progress": the workout it rests on, and what can go up. No new number is named."""

    weight_kg: float
    # The fewest reps among the sets at that weight
    reps: int
    # What the plan asked for, or what was done the time before
    target_reps: int
    reason: Literal["above", "streak", "effort", "top"]
    options: list[Literal["reps", "weight"]]


class RepRecord(BaseModel):
    """What there is to beat: the most reps the user ever did in an exercise with the weight they are using now."""

    weight_kg: float
    reps: int
