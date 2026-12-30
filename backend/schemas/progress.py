"""The progress list and the graph of one exercise."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from schemas.injuries import BodyArea


class ProgressSet(BaseModel):
    """A set on the progress graph. height is where it is drawn and is never shown as a number of kg."""

    weight_kg: float
    reps: int
    height: float


class ProgressRecord(BaseModel):
    weight_kg: float
    reps: int


class ProgressPoint(ProgressSet):
    """The best set of one workout, and what the line shows at that moment."""

    when: datetime
    easy_day: bool
    record: ProgressRecord | None
    line: ProgressSet


class ProgressInjury(BaseModel):
    area: BodyArea
    started_at: datetime
    # Empty while it still hurts
    resolved_at: datetime | None


class ExerciseProgress(BaseModel):
    """The graph of one exercise, as its owner sees it: the whole history, so zooming needs no new request."""

    kind: Literal["weight", "reps"]
    points: list[ProgressPoint]
    # Only injuries of areas that this exercise loads
    injuries: list[ProgressInjury]


class CoachExerciseProgress(BaseModel):
    """The same graph for a coach: which areas hurt now, and nothing about when or about the past."""

    kind: Literal["weight", "reps"]
    points: list[ProgressPoint]
    hurting_areas: list[BodyArea]


class SmallLinePoint(BaseModel):
    when: datetime
    height: float


class ProgressRow(BaseModel):
    """One exercise in the progress list."""

    exercise_id: int
    kind: Literal["weight", "reps"]
    # Training days, so two workouts on one day count once. With fewer than 3 the screen draws no line
    workouts: int
    last_done: datetime
    last: ProgressSet
    # Against 28 days ago. Empty when there is nothing to compare with
    trend: Literal["up", "same", "down"] | None
    # The last 3 months that the exercise was done in
    line: list[SmallLinePoint]


class CoachProgressRow(ProgressRow):
    """The same row for a coach, who also needs to know whom to check on."""

    # Areas that hurt now and that this exercise loads
    hurting_areas: list[BodyArea]
