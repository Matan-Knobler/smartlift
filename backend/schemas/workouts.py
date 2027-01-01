"""Sets and workouts."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field, model_validator

from database import MAX_ID
from schemas.common import Input, NO_NUL, TextInput


def round_weight(value: float) -> float:
    """Round to the nearest 0.25 kg, the smallest plate step. 0 stays 0 (bodyweight)."""
    if 0 < value < 0.25:
        return 0.25
    return round(value * 4) / 4


# The numbers of a set, with the same limits when it is added and when it is corrected.
# NaN and Infinity are not valid JSON, so they can't appear in a response
SetWeight = Annotated[float, Field(ge=0, le=600, allow_inf_nan=False), AfterValidator(round_weight)]


SetReps = Annotated[int, Field(ge=1, le=100)]
# How long a set that couldn't be sent is still accepted
LATE_SET_DAYS = 7


class WorkoutSetCreate(TextInput):
    """What a client may send to create a set. No id: the database assigns it."""

    # Only the shape is checked here. Whether the exercise exists is checked against the database.
    # le: the same limit as ids in an address, so a huge number is a 422, not a database error
    exercise_id: int = Field(ge=1, le=MAX_ID)
    weight_kg: SetWeight
    reps: SetReps
    # A random id from the browser (a UUID), so sending the same set twice saves it once
    # No NUL character: PostgreSQL can't store one and would fail the request
    client_id: str | None = Field(default=None, min_length=8, max_length=64, pattern=NO_NUL)
    # As many reps as possible, after the app offered it
    record_try: bool = False
    # Only for a set that couldn't be sent when it was done: the workout it belongs to, and how long ago
    # it was done. An age and not a time, because the phone's clock can be wrong
    workout_id: int | None = Field(default=None, ge=1, le=MAX_ID)
    seconds_ago: int = Field(default=0, ge=0, le=LATE_SET_DAYS * 24 * 60 * 60)


class WorkoutSetUpdate(Input):
    """What a client may change on a set that is already saved. Only what is sent changes."""

    warmup: bool | None = None
    weight_kg: SetWeight | None = None
    reps: SetReps | None = None

    @model_validator(mode="after")
    def changes_something(self) -> "WorkoutSetUpdate":
        if self.warmup is None and self.weight_kg is None and self.reps is None:
            raise ValueError("Nothing to change")
        return self


class StrengthLeftIn(Input):
    """The exercises where the trainee could have done more. An empty list says there were none. Sent whole."""

    exercise_ids: list[Annotated[int, Field(ge=1, le=MAX_ID)]] = Field(max_length=100)


class WorkoutPlanIn(Input):
    """Which day of a plan a running workout follows, and what was marked as done by hand. Sent whole."""

    # null: without a plan
    program_day_id: int | None = Field(ge=1, le=MAX_ID)
    # Positions of exercises in the day, from 0
    marked_done: list[Annotated[int, Field(ge=0, lt=10)]] = Field(default=[], max_length=10)


# Days that aren't normal. Marked days will be left out of plateau checks and get a softer weight suggestion
Readiness = Literal["tired", "sick"]


class WorkoutUpdate(Input):
    """What a client may change on a workout. null puts it back to a normal day."""

    readiness: Readiness | None


class WorkoutSummary(BaseModel):
    """One workout in a history list: the trainee's own, or the coach's view of it."""

    id: int
    started_at: datetime
    ended_at: datetime | None
    readiness: str | None
    set_count: int
    # Weight times reps, over all the sets
    volume_kg: float


class TraineeSet(BaseModel):
    """A set as the coach sees it, without the fields only the trainee's own app needs."""

    id: int
    exercise_id: int
    weight_kg: float
    reps: int
    created_at: datetime
    is_record: bool
    warmup: bool
    record_try: bool


class SwapDone(BaseModel):
    """An exercise of a workout that was done instead of the one in the plan."""

    exercise_id: int
    instead_of: int


class WorkoutDetail(BaseModel):
    """What opens when a day is opened, by the trainee or by their coach."""

    sets: list[TraineeSet]
    swaps: list[SwapDone]


class ExerciseSets(BaseModel):
    exercise_id: int
    sets: int


class SummaryRecord(BaseModel):
    exercise_id: int
    weight_kg: float
    reps: int


class Summary(BaseModel):
    """One week or month of training."""

    # When each workout started (UTC). The browser counts the days from these
    starts: list[datetime]
    exercises: list[ExerciseSets]
    # The best record of each exercise that had one, newest first
    records: list[SummaryRecord]
