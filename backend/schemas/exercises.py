"""The exercise library."""

from pydantic import BaseModel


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
