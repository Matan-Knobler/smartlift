"""The link between a coach and a trainee, and the coach's notes."""

from datetime import datetime

from pydantic import BaseModel, Field

from database import MAX_ID
from schemas.common import Input, NO_NUL, TextInput
from schemas.injuries import BodyArea


class CoachPublic(BaseModel):
    """Who a code belongs to, shown to a trainee before they send a request."""

    email: str


class CoachLinkCreate(Input):
    """What a trainee sends to ask for a coach."""

    # No NUL character: PostgreSQL can't compare with one and would fail the request
    code: str = Field(min_length=1, max_length=20, pattern=NO_NUL)
    # Off unless the trainee turned it on. It can be changed later, on the coach's screen of the trainee
    share_goals: bool = False


class CoachLinkPublic(BaseModel):
    """An open request or link, as either side sees it. The email is the other person's."""

    id: int
    trainee_id: int
    email: str
    created_at: datetime
    # null while the coach hasn't accepted yet
    accepted_at: datetime | None
    # null while the trainee does not share their goal and weight
    goals_shared_at: datetime | None = None
    # null until the coach accepts, so a waiting request tells them nothing about the trainee's training
    last_workout_at: datetime | None = None
    # Where it hurts right now, oldest first. Empty until the coach accepts, like the rest of the training
    injuries: list[BodyArea] = []
    # When each workout of the last seven days started. The browser sorts them into days, since
    # only it knows where the person's midnight is
    recent_workouts: list[datetime] = []


class SharingIn(Input):
    """What a trainee agrees to let their coach see."""

    share_goals: bool


class NoteIn(TextInput):
    """A new coach note. The targets are optional, and a note may have one, both or none."""

    text: str = Field(min_length=1, max_length=500, pattern=NO_NUL)
    workout_id: int | None = Field(default=None, ge=1, le=MAX_ID)
    exercise_id: int | None = Field(default=None, ge=1, le=MAX_ID)
    # Like on a set: sending the same note twice saves it once
    client_id: str | None = Field(default=None, min_length=8, max_length=64, pattern=NO_NUL)


class NotePublic(BaseModel):
    """A note as the coach or the trainee sees it. Who wrote it stays out, like on a program."""

    id: int
    text: str
    created_at: datetime
    workout_id: int | None
    exercise_id: int | None
    read_at: datetime | None
    # The day of that workout, so the note can name it without loading the workouts
    workout_started_at: datetime | None
