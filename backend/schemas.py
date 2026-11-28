from pydantic import BaseModel, ConfigDict, Field, field_validator


class WorkoutSetCreate(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", str_strip_whitespace=True)

    exercise: str = Field(min_length=1, max_length=60)
    weight_kg: float = Field(ge=0, le=600, allow_inf_nan=False)
    reps: int = Field(ge=1, le=300)

    @field_validator("exercise")
    @classmethod
    def check_has_letter(cls, value: str) -> str:
        if not any(char.isalpha() for char in value):
            raise ValueError("Exercise name must contain at least one letter")
        return value

    @field_validator("weight_kg")
    @classmethod
    def round_weight(cls, value: float) -> float:
        if 0 < value < 0.25:
            return 0.25
        return round(value * 4) / 4