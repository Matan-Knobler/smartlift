"""Training programs, templates and swaps."""

from datetime import datetime

from pydantic import BaseModel, Field, model_validator

from database import MAX_ID
from schemas.common import Input, NO_NUL, TextInput
from schemas.injuries import BodyArea


class ProgramExerciseIn(TextInput):
    """One exercise in a plan, as a client sends it."""

    # Only the shape is checked here. Whether the exercise exists is checked against the database
    exercise_id: int = Field(ge=1, le=MAX_ID)
    sets: int = Field(ge=1, le=8)
    reps: int = Field(ge=1, le=150)
    # The top of a rep range. Left out or null for a single number of reps
    reps_max: int | None = Field(default=None, ge=1, le=150)
    weight_kg: float | None = Field(default=None, ge=0, le=600, allow_inf_nan=False)
    note: str | None = Field(default=None, min_length=1, max_length=200, pattern=NO_NUL)

    # Runs after each field passed on its own, to check the two numbers against each other
    @model_validator(mode="after")
    def range_goes_up(self):
        if self.reps_max is not None and self.reps_max <= self.reps:
            raise ValueError("reps_max must be above reps")
        return self


class ProgramDayIn(TextInput):
    name: str = Field(min_length=1, max_length=25, pattern=NO_NUL)
    exercises: list[ProgramExerciseIn] = Field(min_length=1, max_length=10)


class ProgramIn(TextInput):
    """A whole plan in one request, so it is saved in one piece or not at all."""

    name: str = Field(min_length=1, max_length=30, pattern=NO_NUL)
    days: list[ProgramDayIn] = Field(min_length=1, max_length=7)


class ProgramExercisePublic(BaseModel):
    exercise_id: int
    sets: int
    reps: int
    reps_max: int | None = None
    weight_kg: float | None
    note: str | None
    # The trainee's open injuries that this exercise loads. Empty means it is fine to do
    blocked_by: list[BodyArea] = []
    # What the trainee does instead until the injury heals. Empty when nothing was chosen
    swap_exercise_id: int | None = None


class SwapIn(Input):
    """What to do instead of a planned exercise."""

    exercise_id: int = Field(ge=1, le=MAX_ID)


class PainReport(BaseModel):
    """An exercise that hurt an area that is still injured, for the coach."""

    exercise_id: int
    area: BodyArea
    # In how many workouts, and when was the last one
    times: int
    last_at: datetime


class InjuryMark(BaseModel):
    """An exercise that loads an injured area, for the screen where a plan is built."""

    exercise_id: int
    areas: list[BodyArea]
    # On the gentle list, so it may still be added, with a warning. Without it, adding is refused
    caution: bool


class Alternative(BaseModel):
    """An exercise to do instead of one that loads an injured area."""

    exercise_id: int
    # Still loads the injured area, only more gently
    caution: bool
    # Nothing for the same muscle was possible
    other_muscle: bool


class PlaceSwap(BaseModel):
    """What one workout did instead of the exercise in this place of the day."""

    position: int
    exercise_id: int


class DayDone(BaseModel):
    """The last workout that followed a day of the plan. Every workout starts from zero, so this is only about that one."""

    workout_id: int
    started_at: datetime
    # How many of the day's exercises were finished in it
    done: int
    swaps: list[PlaceSwap] = []


class ProgramDayPublic(BaseModel):
    id: int
    name: str
    exercises: list[ProgramExercisePublic]
    # Empty when no workout followed this day yet
    last: DayDone | None = None


class ProgramPublic(BaseModel):
    """A plan as the trainee or the coach sees it. Who the coach is stays out: the trainee needs
    only to know whether it came from a coach."""

    id: int
    name: str
    created_at: datetime
    by_coach: bool
    days: list[ProgramDayPublic]


class TemplateExercisePublic(BaseModel):
    exercise_id: int
    sets: int
    reps: int


class TemplateDayPublic(BaseModel):
    key: str
    exercises: list[TemplateExercisePublic]


class TemplatePublic(BaseModel):
    """A ready made program. The keys are names the screen translates."""

    key: str
    days: list[TemplateDayPublic]
