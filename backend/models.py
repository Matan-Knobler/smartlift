from sqlmodel import Field, SQLModel


class WorkoutSet(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    exercise: str
    weight_kg: float
    reps: int