from datetime import date, datetime

from sqlalchemy import JSON, Column, Index, UniqueConstraint, false, text
from sqlmodel import Field, SQLModel


class WorkoutSet(SQLModel, table=True):
    """A set as stored in the database. What clients may send is in schemas/."""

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
    # A warm-up counts for nothing: not for records, not for the volume and not for the plan
    warmup: bool = Field(default=False, sa_column_kwargs={"server_default": false()})
    # The trainee went for as many reps as possible in this set (rep_record.py). It counts like any other set
    record_try: bool = Field(default=False, sa_column_kwargs={"server_default": false()})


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
    # The day of a plan this workout follows. Empty when it follows none. The day stays after the plan is
    # replaced, so an old workout still knows what it was
    program_day_id: int | None = Field(default=None, foreign_key="programday.id", index=True)
    # Positions in that day that the trainee marked as done by hand, with fewer sets than planned
    marked_done: list[int] = Field(default_factory=list, sa_column=Column(JSON, nullable=False, server_default=text("'[]'")))
    # How the trainee felt that day: "tired" or "sick". Empty means a normal day. An injury is not a mood of the day: it is in the Injury table
    readiness: str | None = None
    # The exercises where the trainee could have done more, as answered when it ended. Empty (NULL) means no answer,
    # which is not the same as an empty list: that one says there was nothing left in any of them
    strength_left: list[int] | None = Field(default=None, sa_column=Column(JSON(none_as_null=True), nullable=True))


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
    # When they signed up. Empty for accounts from before it was kept
    created_at: datetime | None = Field(default=None, index=True)


class PasswordReset(SQLModel, table=True):
    """A code that was emailed to choose a new password. Only hashes are kept (password_reset.py)."""

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    # The browser that asked for the code. Only there it works
    request_hash: str = Field(unique=True, index=True)
    code_hash: str
    attempts: int = 0
    created_at: datetime = Field(index=True)
    # Filled when the code was used, or when the password changed in another way. Then it no longer works
    used_at: datetime | None = None


class SignUpCode(SQLModel, table=True):
    """A code that was emailed to open an account. Only hashes are kept, not even the email (sign_up_code.py)."""

    id: int | None = Field(default=None, primary_key=True)
    # Counts the codes asked for one address. Also written when the address already has an account
    email_hash: str = Field(index=True)
    request_hash: str = Field(unique=True, index=True)
    code_hash: str
    attempts: int = 0
    created_at: datetime = Field(index=True)
    used_at: datetime | None = None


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
    # Since when the coach may see the trainee's goal and weight. null = not shared, the default
    goals_shared_at: datetime | None = None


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
    # The same steps in Hebrew, for the exercises that were translated. Empty means "show the English ones"
    instructions_he: list[str] = Field(
        default_factory=list, sa_column=Column(JSON, nullable=False, server_default=text("'[]'"))
    )
    # Body areas the exercise puts load on, so it can be left out while one of them hurts
    loads_areas: list[str] = Field(
        default_factory=list, sa_column=Column(JSON, nullable=False, server_default=text("'[]'"))
    )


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
    # One of the areas in schemas/. A plain string here, because the server checks it on the way in
    area: str
    # When the trainee marked it (UTC)
    started_at: datetime
    # Empty while it still hurts
    resolved_at: datetime | None = None


class ExerciseFeel(SQLModel, table=True):
    """Whether one exercise of a workout hurt an injured area, as the trainee answered when it ended.

    No row means no answer, which is not the same as "it didn't hurt"."""

    # One answer per exercise and area in a workout. The area is part of it, because one exercise
    # can load two injured areas and hurt only one of them
    __table_args__ = (
        UniqueConstraint("workout_id", "exercise_id", "area", name="uq_feel_per_exercise_and_area"),
    )

    id: int | None = Field(default=None, primary_key=True)
    # The owner of the workout is the owner of the answer, so there is no user_id of its own
    workout_id: int = Field(foreign_key="workout.id")
    exercise_id: int = Field(foreign_key="exercise.id", index=True)
    # One of the areas in schemas/
    area: str
    hurt: bool


class ExerciseSwap(SQLModel, table=True):
    """What the trainee does instead of an exercise while an injury keeps them from it.

    It is never deleted when the injury heals: it just stops counting, because the exercise isn't blocked any more."""

    __table_args__ = (UniqueConstraint("user_id", "exercise_id", name="uq_one_swap_per_exercise"),)

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id")
    # What the plan says, and what is done instead
    exercise_id: int = Field(foreign_key="exercise.id")
    swap_exercise_id: int = Field(foreign_key="exercise.id")
    # Chosen for an injury that was open then. A later injury starts with no swaps
    created_at: datetime


class WorkoutSwap(SQLModel, table=True):
    """Another exercise instead of a planned one, in one workout only. The next workout follows the plan again."""

    # One per place in the day, so choosing again replaces the first choice, even for two taps at the same moment
    __table_args__ = (UniqueConstraint("workout_id", "position", name="uq_one_swap_per_place"),)

    id: int | None = Field(default=None, primary_key=True)
    # The owner of the workout is the owner of the swap, so there is no user_id of its own
    workout_id: int = Field(foreign_key="workout.id")
    # Which exercise of the workout's plan day, from 0. The place and not the exercise, because a day may have one twice
    position: int
    # What is done instead
    exercise_id: int = Field(foreign_key="exercise.id")


class Program(SQLModel, table=True):
    """A training plan for one trainee: from a coach, or built by the trainee (no coach).

    A new plan replaces the old one by giving the old one a replaced_at, so the history stays and
    the trainee never sees a plan that is half changed. The dates are the state, like on a coach link."""

    # Two partial unique indexes, like on running workouts and open links: only the current plans
    # are counted. Two, because in an index two empty values are never equal, so a plan with no
    # coach needs an index of its own. Each database reads only its own *_where, so both are given
    __table_args__ = (
        Index(
            "uq_one_current_program_per_coach",
            "trainee_id",
            "coach_id",
            unique=True,
            sqlite_where=text("replaced_at IS NULL AND coach_id IS NOT NULL"),
            postgresql_where=text("replaced_at IS NULL AND coach_id IS NOT NULL"),
        ),
        Index(
            "uq_one_current_own_program",
            "trainee_id",
            unique=True,
            sqlite_where=text("replaced_at IS NULL AND coach_id IS NULL"),
            postgresql_where=text("replaced_at IS NULL AND coach_id IS NULL"),
        ),
    )

    id: int | None = Field(default=None, primary_key=True)
    # Who trains with it
    trainee_id: int = Field(foreign_key="user.id", index=True)
    # The coach who sent it. Empty for a plan the trainee built for themself
    coach_id: int | None = Field(default=None, foreign_key="user.id")
    name: str
    # When it was saved (UTC)
    created_at: datetime
    # Filled when a newer plan from the same side took its place. Empty = the current one
    replaced_at: datetime | None = None


class ProgramDay(SQLModel, table=True):
    """One training day of a plan, for example "Legs"."""

    id: int | None = Field(default=None, primary_key=True)
    program_id: int = Field(foreign_key="program.id", index=True)
    # The order of the days in the plan, from 0
    position: int
    name: str


class ProgramExercise(SQLModel, table=True):
    """One exercise in a plan's day, with how much to do of it."""

    id: int | None = Field(default=None, primary_key=True)
    day_id: int = Field(foreign_key="programday.id", index=True)
    # The order inside the day, from 0
    position: int
    # Points to the library, like a set does, so the database refuses an exercise that doesn't exist
    exercise_id: int = Field(foreign_key="exercise.id")
    sets: int
    reps: int
    # The top of a rep range like 6-10, where reps is the bottom. Empty means exactly reps
    reps_max: int | None = None
    # Empty when the plan leaves the weight to the trainee
    weight_kg: float | None = None
    note: str | None = None


class CoachNote(SQLModel, table=True):
    """A note from a coach to a trainee, optionally about one workout or one exercise.

    Both targets empty means a general note. The trainee sees the notes of the coach they are
    linked to right now; after a disconnect the rows stay, like a coach's program does."""

    # The same client_id sent twice to one trainee is the same note, like with sets
    __table_args__ = (
        Index(
            "uq_note_client_id",
            "coach_id",
            "trainee_id",
            "client_id",
            unique=True,
            sqlite_where=text("client_id IS NOT NULL"),
            postgresql_where=text("client_id IS NOT NULL"),
        ),
    )

    id: int | None = Field(default=None, primary_key=True)
    trainee_id: int = Field(foreign_key="user.id", index=True)
    coach_id: int = Field(foreign_key="user.id")
    text: str
    # When it was written (UTC)
    created_at: datetime
    # When the trainee tapped it (UTC). None = not read yet
    read_at: datetime | None = None
    # What the note is about. Both empty = a general note
    workout_id: int | None = Field(default=None, foreign_key="workout.id")
    exercise_id: int | None = Field(default=None, foreign_key="exercise.id")
    # A random id from the browser, the same when it retries one note
    client_id: str | None = None


class Profile(SQLModel, table=True):
    """What a user chose to tell about themselves. Every field is optional."""

    # The owner is also the key, so a user can't have two profiles
    user_id: int = Field(foreign_key="user.id", primary_key=True)
    name: str | None = None
    birth_year: int | None = None
    sex: str | None = None
    height_cm: int | None = None
    goal: str | None = None
    activity: str | None = None
    # When the goal or the activity last changed. Older data says nothing about the new plan
    plan_since: date | None = None


class BodyWeight(SQLModel, table=True):
    """One weighing. Old rows stay, because the calorie target follows how the weight changes."""

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    weight_kg: float
    # When the user was weighed (UTC)
    measured_at: datetime


class CalorieAnswer(SQLModel, table=True):
    """What a user answered to a suggested change of the calorie target. The accepted changes add up."""

    # One answer a day, so a double tap can't add the same change twice
    __table_args__ = (UniqueConstraint("user_id", "day", name="uq_calorie_answer_per_day"),)

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id")
    day: date
    change_kcal: int
    accepted: bool
    # What the profile said then. After a change of either, the old answers no longer count
    goal: str
    activity: str | None = None


class WeightGoal(SQLModel, table=True):
    """The body weight a user is aiming for. A new target replaces the old one."""

    # The owner is also the key, so a user can't have two weight goals
    user_id: int = Field(foreign_key="user.id", primary_key=True)
    # Where the user was when the goal was set, filled by the server. Empty until the first weighing.
    # Below the target means gaining, above it means losing
    start_kg: float | None = None
    target_kg: float
    # When the average of a week first reached the target. A new target clears it
    achieved_at: datetime | None = None


class StrengthGoal(SQLModel, table=True):
    """The weight a user is aiming to lift in one exercise. A new target replaces the old one."""

    # One goal per exercise for each user, enforced by the database
    __table_args__ = (UniqueConstraint("user_id", "exercise_id", name="uq_strength_goal_per_exercise"),)

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    exercise_id: int = Field(foreign_key="exercise.id")
    # The heaviest set when the goal was set, filled by the server. Empty if never trained
    start_kg: float | None = None
    target_kg: float
    # When a set first reached the target. Empty again if no saved set reaches it any more. A new target clears it
    achieved_at: datetime | None = None


class FoodValues(SQLModel):
    """What is in 100 grams of a food, like the table on a package. Not a table: the two below start from it.

    None means that the package or the source doesn't say, which is not the same as 0."""

    kcal: float
    protein_g: float
    # Without the fiber, as on an Israeli package
    carbs_g: float
    fat_g: float
    saturated_fat_g: float | None = None
    sugars_g: float | None = None
    fiber_g: float | None = None
    sodium_mg: float | None = None


class UserFood(FoodValues, table=True):
    """A product that a user typed in from its package. Only its owner sees it."""

    __table_args__ = (
        # The same form sent twice is one product, like with entries
        Index(
            "uq_user_food_client_id",
            "user_id",
            "client_id",
            unique=True,
            sqlite_where=text("client_id IS NOT NULL"),
            postgresql_where=text("client_id IS NOT NULL"),
        ),
    )

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    name: str
    # What one unit weighs, like a tub of 150 grams. Empty: only grams
    unit_grams: float | None = None
    created_at: datetime
    client_id: str | None = None
    # The digits under the bars, when the product was scanned. The next scan finds it without asking anyone
    barcode: str | None = None


class FoodEntry(FoodValues, table=True):
    """Something a user ate on one day.

    It keeps the name and the values of that moment, so a later fix in the food list doesn't change
    days that already passed. A product that its owner fixes does change the last week (food.py)."""

    __table_args__ = (
        # The same tap sent twice is one entry, like with sets
        Index(
            "uq_food_entry_client_id",
            "user_id",
            "client_id",
            unique=True,
            sqlite_where=text("client_id IS NOT NULL"),
            postgresql_where=text("client_id IS NOT NULL"),
        ),
        # The day's list, and what was eaten lately
        Index("ix_foodentry_user_day", "user_id", "day"),
    )

    id: int | None = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id")
    # The day on the user's own calendar, so a late dinner doesn't move to tomorrow
    day: date
    # One of the two: a food from data/foods.json, or a product of the user. Both are empty after that product was deleted
    food_key: str | None = None
    user_food_id: int | None = Field(default=None, foreign_key="userfood.id", index=True)
    name: str
    # As the user chose it: 2 of "unit", or 250 of "gram"
    amount: float
    unit: str
    # What one of that unit weighs. 1 for grams
    unit_grams: float
    created_at: datetime
    client_id: str | None = None


class SetAnalysis(SQLModel, table=True):
    """What a video of one set showed. Filming the set again replaces it."""

    # The set is the key, so a set can't have two. Its owner is the owner of this too
    set_id: int = Field(foreign_key="workoutset.id", primary_key=True)
    # One list of fault codes per rep (schemas/analysis.py)
    reps: list[list[str]] = Field(sa_column=Column(JSON, nullable=False))
    checked: bool
