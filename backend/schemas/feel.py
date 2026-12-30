"""How an exercise felt."""

from pydantic import BaseModel, ConfigDict, Field

from database import MAX_ID
from schemas.injuries import BodyArea


class FeelQuestion(BaseModel):
    """One injured area, and the exercises of a workout that load it."""

    area: BodyArea
    exercise_ids: list[int]


class PendingFeel(BaseModel):
    """The workout the trainee is asked about, after it ended."""

    workout_id: int
    questions: list[FeelQuestion]


class FeelAnswer(BaseModel):
    """Whether one exercise hurt one injured area."""

    model_config = ConfigDict(strict=True, extra="forbid")

    exercise_id: int = Field(ge=1, le=MAX_ID)
    area: BodyArea
    hurt: bool


class FeelAnswers(BaseModel):
    """All the answers about one workout, sent together."""

    model_config = ConfigDict(strict=True, extra="forbid")

    answers: list[FeelAnswer] = Field(min_length=1, max_length=200)
