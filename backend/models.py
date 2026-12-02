from sqlmodel import Field, SQLModel

class WorkoutSet(SQLModel, table=True):
    """A set as stored in the database. What clients may send is in schemas.py."""

    # Assigned by the database on save, so it starts as None
    id: int | None = Field(default=None, primary_key=True)
    exercise: str
    weight_kg: float
    reps: int
    # The owner. Taken from the login token, never from what the client sends
    user_id: int = Field(foreign_key="user.id", index=True)

class User(SQLModel, table=True):
    """A user as stored in the database. The password is kept only as a hash, never as typed."""

    id: int | None = Field(default=None, primary_key=True)
    # Unique, so the database itself refuses a second account with the same email
    email: str = Field(unique=True, index=True)
    hashed_password: str
    role: str