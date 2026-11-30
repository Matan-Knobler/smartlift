from pydantic import BaseModel, ConfigDict, Field, field_validator


class WorkoutSetCreate(BaseModel):
    """What a client may send to create a set. No id: the database assigns it."""

    # strict: no silent type conversion ("5" is rejected, not turned into 5)
    # forbid: unknown fields like "id" are rejected, not silently ignored
    model_config = ConfigDict(strict=True, extra="forbid", str_strip_whitespace=True)

    exercise: str = Field(min_length=1, max_length=60)
    # NaN and Infinity are not valid JSON, so they can't appear in a response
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
        """Round to the nearest 0.25 kg, the smallest plate step. 0 stays 0 (bodyweight)."""
        if 0 < value < 0.25:
            return 0.25
        return round(value * 4) / 4
