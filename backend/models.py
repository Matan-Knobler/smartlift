from sqlmodel import Field, SQLModel


class WorkoutSet(SQLModel, table=True):
    """A set as stored in the database. What clients may send is in schemas.py."""

    # Assigned by the database on save, so it starts as None
    id: int | None = Field(default=None, primary_key=True)
    exercise: str
    weight_kg: float
    reps: int