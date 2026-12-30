from datetime import date, datetime, timezone
from typing import Annotated, Literal

from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from common_passwords import is_common_password
from database import MAX_ID

# Any text without the NUL character (code 0). SQLite accepts it, PostgreSQL text can't hold it
NO_NUL = r"^[^\x00]*$"
# A time from the address bar. A year like 1 or 9999 overflows when it is moved to UTC, and the server answered 500
QueryTime = Annotated[AwareDatetime, Field(ge=datetime(1900, 1, 1, tzinfo=timezone.utc), le=datetime(9000, 1, 1, tzinfo=timezone.utc))]


class Input(BaseModel):
    """The rules for everything a client sends. Every request body starts from here."""

    # strict: no silent type conversion ("5" is rejected, not turned into 5)
    # forbid: unknown fields like "id" are rejected, not silently ignored
    model_config = ConfigDict(strict=True, extra="forbid")


class TextInput(Input):
    """A body with names or notes: spaces around a text are dropped. Not for passwords, where a space counts."""

    model_config = ConfigDict(str_strip_whitespace=True)


def round_weight(value: float) -> float:
    """Round to the nearest 0.25 kg, the smallest plate step. 0 stays 0 (bodyweight)."""
    if 0 < value < 0.25:
        return 0.25
    return round(value * 4) / 4


# The numbers of a set, with the same limits when it is added and when it is corrected.
# NaN and Infinity are not valid JSON, so they can't appear in a response
SetWeight = Annotated[float, Field(ge=0, le=600, allow_inf_nan=False), AfterValidator(round_weight)]
SetReps = Annotated[int, Field(ge=1, le=100)]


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


# Where it hurts. Coarse on purpose: the coach reads it as "no exercises that load this", not as a diagnosis
BodyArea = Literal["neck", "shoulder", "elbow", "wrist", "upper_back", "lower_back", "hip", "knee", "ankle"]


class InjuryCreate(Input):
    """What a client sends to say something hurts. The owner and the time are set by the server."""

    area: BodyArea


class InjuryPublic(BaseModel):
    """An injury as its owner sees it."""

    id: int
    area: BodyArea
    started_at: datetime


class WorkoutUpdate(Input):
    """What a client may change on a workout. null puts it back to a normal day."""

    readiness: Readiness | None


def refuse_common(value: str) -> str:
    if is_common_password(value):
        raise ValueError("This password is too common")
    return value


# The rules for choosing a password. Only for a new one, so an old account with a weak password can still log in.
# The maximum stops a huge string from slowing down the deliberately slow hashing
NewPassword = Annotated[str, Field(min_length=8, max_length=128), AfterValidator(refuse_common)]


class UserCreate(Input):
    """What a client sends to sign up. The password arrives as typed and is hashed before saving."""

    email: EmailStr = Field(max_length=254)
    password: NewPassword
    role: Literal["trainee", "coach"]

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, value: str) -> str:
        """Matan@Gmail.com and matan@gmail.com are the same person, so they must be one account."""
        return value.lower()


class UserPublic(BaseModel):
    """What the API returns about a user. Never the password hash."""

    id: int
    email: str
    role: str
    # A coach's own code, to show and share. These replies only ever go to the user themself
    coach_code: str | None


class AccountDelete(Input):
    """What a client sends to delete the account: the password, to prove it is really the owner."""

    password: str = Field(max_length=128)


class PasswordChange(Input):
    """The password now, to prove it is really the owner, and the one to use from now on."""

    current_password: str = Field(max_length=128)
    new_password: NewPassword


class PasswordResetRequest(Input):
    """Asks for an email with a code to choose a new password, in the language of the screen."""

    email: EmailStr = Field(max_length=254)
    language: Literal["he", "en"] = "he"

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, value: str) -> str:
        """Saved in lowercase on sign-up, so it must be compared in lowercase."""
        return value.lower()


class PasswordResetAsked(BaseModel):
    """What the browser sends back together with the emailed code."""

    request_id: str


class PasswordResetConfirm(Input):
    """The emailed code, and the password to use from now on."""

    request_id: str = Field(max_length=100)
    code: str = Field(pattern=r"^[0-9]{8}$")
    new_password: NewPassword


class LoginRequest(Input):
    """What a client sends to log in."""

    email: EmailStr = Field(max_length=254)
    password: str = Field(max_length=128)

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, value: str) -> str:
        """Saved lowercase at sign-up, so it must be looked up lowercase too."""
        return value.lower()


class ExerciseSummary(BaseModel):
    """What the exercise list needs. The long fields wait for the details screen."""

    id: int
    name: str
    name_he: str | None
    primary_muscle: str
    category: str
    equipment: str | None
    image_start: str | None
    image_end: str | None
    # What people call it in the gym, in Hebrew letters. Only the picker's search reads it
    aliases_he: list[str] = []


class ExerciseDetail(ExerciseSummary):
    """One exercise with everything, for its details screen."""

    secondary_muscles: list[str]
    level: str
    instructions: list[str]
    instructions_he: list[str]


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


class ProgramExerciseIn(TextInput):
    """One exercise in a plan, as a client sends it."""

    # Only the shape is checked here. Whether the exercise exists is checked against the database
    exercise_id: int = Field(ge=1, le=MAX_ID)
    sets: int = Field(ge=1, le=8)
    reps: int = Field(ge=1, le=150)
    weight_kg: float | None = Field(default=None, ge=0, le=600, allow_inf_nan=False)
    note: str | None = Field(default=None, min_length=1, max_length=200, pattern=NO_NUL)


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


Unit = Literal["gram", "unit", "slice", "tub", "cup", "tbsp", "tsp"]


class FoodUnit(BaseModel):
    unit: Unit
    grams: float


class FoodTogether(BaseModel):
    """What is often eaten with a food, and how much of it to offer."""

    key: str
    amount: float
    unit: Unit


class FoodPublic(BaseModel):
    """A food from the list, with what is in 100 grams of it."""

    key: str
    # The browser starts from a spoon of oil or sugar and not from 100 grams, and this is how it knows
    group: str
    name_he: str
    name_en: str
    kcal: float
    protein_g: float
    carbs_g: float
    fat_g: float
    saturated_fat_g: float | None
    sugars_g: float | None
    fiber_g: float | None
    sodium_mg: float | None
    # What people type that isn't in the name, like cheese for cottage
    aliases_he: list[str]
    # Besides grams, which always work
    units: list[FoodUnit]
    # The name of the picture file. Dishes that look alike share one
    picture: str
    goes_with: list[FoodTogether] = []


# Nothing holds more than 100 grams in 100 grams. The most energy is in pure fat, about 900 kcal
Grams = Annotated[float, Field(ge=0, le=100, allow_inf_nan=False)]


class UserFoodIn(TextInput):
    """A product as its package describes it, for 100 grams. What the package doesn't say stays empty."""

    name: str = Field(min_length=1, max_length=80, pattern=NO_NUL)
    kcal: float = Field(ge=0, le=900, allow_inf_nan=False)
    protein_g: Grams
    carbs_g: Grams
    fat_g: Grams
    saturated_fat_g: Grams | None = None
    sugars_g: Grams | None = None
    fiber_g: Grams | None = None
    # Pure salt has about 39,000
    sodium_mg: float | None = Field(default=None, ge=0, le=40000, allow_inf_nan=False)
    unit_grams: float | None = Field(default=None, ge=1, le=2000, allow_inf_nan=False)

    @model_validator(mode="after")
    def parts_fit(self):
        """Catches a number typed in the wrong field. A little over is allowed, because packages round."""
        if self.protein_g + self.carbs_g + self.fat_g > 102:
            raise ValueError("Protein, carbs and fat are more than 100 grams together")
        if self.sugars_g is not None and self.sugars_g > self.carbs_g + 1:
            raise ValueError("More sugars than carbs")
        if self.saturated_fat_g is not None and self.saturated_fat_g > self.fat_g + 1:
            raise ValueError("More saturated fat than fat")
        return self


class NewUserFood(UserFoodIn):
    # Like on an entry: a form that is sent again after a lost answer doesn't make a second product
    client_id: str | None = Field(default=None, min_length=8, max_length=64, pattern=NO_NUL)


class UserFoodPublic(BaseModel):
    id: int
    name: str
    kcal: float
    protein_g: float
    carbs_g: float
    fat_g: float
    saturated_fat_g: float | None
    sugars_g: float | None
    fiber_g: float | None
    sodium_mg: float | None
    unit_grams: float | None


class FoodAmount(Input):
    """How much was eaten. How much a unit weighs is the server's to say."""

    amount: float = Field(gt=0, le=5000, allow_inf_nan=False)
    unit: Unit


class FoodEntryIn(FoodAmount):
    # strict would refuse a date written as text, and JSON has no other way
    day: date = Field(strict=False)
    food_key: str | None = Field(default=None, max_length=80, pattern=NO_NUL)
    user_food_id: int | None = Field(default=None, ge=1, le=MAX_ID)
    # Like on a set: sending the same entry twice saves it once
    client_id: str | None = Field(default=None, min_length=8, max_length=64, pattern=NO_NUL)

    @model_validator(mode="after")
    def one_food(self):
        if (self.food_key is None) == (self.user_food_id is None):
            raise ValueError("Send food_key or user_food_id")
        return self


class FoodEntryPublic(UserFoodPublic):
    """One line in the day. The values are for 100 grams, and what was eaten is amount * unit_grams."""

    day: date
    food_key: str | None
    user_food_id: int | None
    amount: float
    unit: Unit
    unit_grams: float
    # So the screen can match a saved entry to the tap it came from
    client_id: str | None


class FoodHabit(BaseModel):
    """What this user usually adds after a food. Empty: they eat it often enough to know that they add nothing."""

    food_key: str | None
    user_food_id: int | None
    goes_with: list[FoodEntryPublic]


class Ready(BaseModel):
    """"Ready to progress": the workout it rests on, and what can go up. No new number is named."""

    weight_kg: float
    # The fewest reps among the sets at that weight
    reps: int
    # What the plan asked for, or what was done the time before
    target_reps: int
    reason: Literal["above", "streak", "effort"]
    options: list[Literal["reps", "weight"]]


class RepRecord(BaseModel):
    """What there is to beat: the most reps the user ever did in an exercise with the weight they are using now."""

    weight_kg: float
    reps: int


class ProgressSet(BaseModel):
    """A set on the progress graph. height is where it is drawn and is never shown as a number of kg."""

    weight_kg: float
    reps: int
    height: float


class ProgressPoint(ProgressSet):
    """The best set of one workout, and what the line shows at that moment."""

    when: datetime
    easy_day: bool
    record_try: bool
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
    # With fewer than 3 the screen draws no line
    workouts: int
    last_done: datetime
    last: ProgressSet
    # Against 28 days ago. Empty when there is nothing to compare with
    trend: Literal["up", "same", "down"] | None
    # The last 3 months that the exercise was done in
    line: list[SmallLinePoint]
