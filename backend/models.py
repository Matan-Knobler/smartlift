from datetime import datetime

from sqlalchemy import JSON, Column, Index, text
from sqlmodel import Field, SQLModel


class WorkoutSet(SQLModel, table=True):
    """A set as stored in the database. What clients may send is in schemas.py."""

    # The same client_id sent twice by one user is the same set. Only sets that have one are counted
    __table_args__ = (
        Index(
            "uq_set_client_id_per_user",
            "user_id",
            "client_id",
            unique=True,
            sqlite_where=text("client_id IS NOT NULL"),
            postgresql_where=text("client_id IS NOT NULL"),
        ),
        # The record check looks up a user's sets of one exercise and takes the best weight, then the best reps
        Index("ix_workoutset_user_exercise_weight_reps", "user_id", "exercise_id", "weight_kg", "reps"),
        # "When was this workout's last set": the newest created_at among one workout's sets
        Index("ix_workoutset_workout_created", "workout_id", "created_at"),
    )

    # Assigned by the database on save, so it starts as None
    id: int | None = Field(default=None, primary_key=True)
    # Points to the library, so the same exercise is always the same row, whatever it's called
    exercise_id: int = Field(foreign_key="exercise.id", index=True)
    weight_kg: float
    reps: int
    # The owner. Taken from the login token, never from what the client sends
    user_id: int = Field(foreign_key="user.id", index=True)
    # The workout it was done in, so a session's sets can be grouped, timed and summed
    workout_id: int = Field(foreign_key="workout.id", index=True)
    # When the set was saved (UTC). Shows when the last set of a workout happened,
    # which is how a forgotten workout is noticed and given the right end time
    created_at: datetime
    # Made by the browser for each tap on "add" and kept until the server answers, so a retry after a
    # lost answer finds the set that was already saved instead of saving it twice. Empty for old sets
    client_id: str | None = None
    # True when this set beat everything before it in the same exercise: a heavier weight,
    # or the same top weight for more reps (more reps, for a bodyweight set). Never the first set
    is_record: bool = False


class Workout(SQLModel, table=True):
    """One training session. Sets point here, so a day's work can be grouped, timed and summed."""

    # A partial unique index: only rows where ended_at is empty are counted, so a user can have
    # any number of finished workouts but at most one running. The database enforces what the
    # code only checks, which matters when two requests arrive at the same moment
    __table_args__ = (
        # Each database reads only its own *_where, so both are given
        Index(
            "uq_one_running_workout_per_user",
            "user_id",
            unique=True,
            sqlite_where=text("ended_at IS NULL"),
            postgresql_where=text("ended_at IS NULL"),
        ),
        # The week strip asks for one user's workouts since a date, oldest first
        Index("ix_workout_user_started", "user_id", "started_at"),
    )

    id: int | None = Field(default=None, primary_key=True)
    # The owner, taken from the login token like everywhere else
    user_id: int = Field(foreign_key="user.id", index=True)
    # Set by the server, in UTC, so the timer survives closing the app
    started_at: datetime
    # Empty while the workout is still going
    ended_at: datetime | None = None
    # The last time the trainee said "still training" without logging a set (cardio, a long rest).
    # Counts as activity, so the server doesn't end the workout under someone who is still there
    last_seen_at: datetime | None = None
    # How the trainee felt that day: "tired" or "sick". Empty means a normal day. An injury is not a mood of the day: it is in the Injury table
    readiness: str | None = None


class User(SQLModel, table=True):
    """A user as stored in the database. The password is kept only as a hash, never as typed."""

    id: int | None = Field(default=None, primary_key=True)
    # Unique, so the database itself refuses a second account with the same email
    email: str = Field(unique=True, index=True)
    hashed_password: str
    role: str
    # Written into every login token. Logging out adds one, so every token made before is refused,
    # on every device: a copied token stops working too
    token_version: int = 0
    # A coach gives this code to trainees, and they enter it to ask for a link. Empty for trainees
    coach_code: str | None = Field(default=None, unique=True, index=True)


class CoachLink(SQLModel, table=True):
    """A trainee's request to train with a coach, and the link it becomes once the coach accepts.

    The dates are the state: waiting until accepted_at is filled, over once ended_at is.
    Ended links stay as history, and coming back to a coach is a new row."""

    # A partial unique index, like the one on running workouts: only open rows are counted, so a
    # trainee can have many ended links but at most one request or coach at a time
    __table_args__ = (
        Index(
            "uq_one_open_link_per_trainee",
            "trainee_id",
            unique=True,
            sqlite_where=text("ended_at IS NULL"),
            postgresql_where=text("ended_at IS NULL"),
        ),
    )

    id: int | None = Field(default=None, primary_key=True)
    coach_id: int = Field(foreign_key="user.id", index=True)
    trainee_id: int = Field(foreign_key="user.id")
    # When the trainee asked (UTC)
    created_at: datetime
    # Empty until the coach accepts. The coach sees nothing before that
    accepted_at: datetime | None = None
    # Filled when either side declines, cancels or disconnects. Access stops at that moment
    ended_at: datetime | None = None


class Exercise(SQLModel, table=True):
    """An exercise from the library. Sets point here instead of storing a typed name."""

    id: int | None = Field(default=None, primary_key=True)
    # English name from the source library, unique so the same exercise can't appear twice
    name: str = Field(unique=True, index=True)
    # Empty until translated, and then the English name is shown instead
    name_he: str | None = None
    primary_muscle: str = Field(index=True)
    # Lists can't go in a plain SQLite column, so they are stored as JSON text.
    # default_factory gives every exercise its own empty list instead of one shared list
    secondary_muscles: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    # The library's type, e.g. "strength" or "stretching". Stretches and cardio get their own areas
    category: str = Field(index=True)
    # beginner, intermediate or expert
    level: str
    # Empty for stretches and moves that need nothing
    equipment: str | None = None
    # Paths inside the library's image folder, e.g. "Barbell_Squat/0.jpg".
    # Start and end of the movement, shown one after the other like a short animation
    image_start: str | None = None
    image_end: str | None = None
    # How to do it, one step per item. English for now
    instructions: list[str] = Field(default_factory=list, sa_column=Column(JSON))


class Injury(SQLModel, table=True):
    """Something that hurts, until the trainee says it doesn't. The dates are the state, like on a coach link.

    Ended injuries stay as history, and the same area hurting again is a new row."""

    # A partial unique index, like the ones on running workouts and open links: only open rows are
    # counted, so one area can't be open twice, even for two requests at the same moment
    __table_args__ = (
        Index(
            "uq_one_open_injury_per_area",
            "user_id",
            "area",
            unique=True,
            sqlite_where=text("resolved_at IS NULL"),
            postgresql_where=text("resolved_at IS NULL"),
        ),
    )

    id: int | None = Field(default=None, primary_key=True)
    # The owner, taken from the login token like everywhere else
    user_id: int = Field(foreign_key="user.id", index=True)
    # One of the areas in schemas.py. A plain string here, because the server checks it on the way in
    area: str
    # When the trainee marked it (UTC)
    started_at: datetime
    # Empty while it still hurts
    resolved_at: datetime | None = None
