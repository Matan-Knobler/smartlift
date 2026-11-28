from pydantic import BaseModel, Field, field_validator


class WorkoutSetCreate(BaseModel):
    exercise: str = Field(min_length=1, max_length=60)
    weight_kg: float = Field(ge=0, le=600)
    reps: int = Field(ge=1, le=300)

    @field_validator("exercise")
    @classmethod
    def clean_exercise(cls, value: str) -> str:
        value = value.strip()
        if not any(char.isalpha() for char in value):
            raise ValueError("Exercise name must contain at least one letter")
        return value

    @field_validator("weight_kg")
    @classmethod
    def round_weight(cls, value: float) -> float:
        return round(value * 4) / 4