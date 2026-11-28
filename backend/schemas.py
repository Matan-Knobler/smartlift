from pydantic import BaseModel


class WorkoutSet(BaseModel):
    exercise: str
    weight_kg: float
    reps: int