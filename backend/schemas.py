from pydantic import BaseModel


class WorkoutSetCreate(BaseModel):
    exercise: str
    weight_kg: float
    reps: int