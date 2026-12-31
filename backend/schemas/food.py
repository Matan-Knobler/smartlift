"""The food diary."""

from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, Field, model_validator

from database import MAX_ID
from schemas.common import Input, NO_NUL, TextInput

Unit = Literal["gram", "unit", "slice", "tub", "cup", "tbsp", "tsp"]

# EAN-8 and EAN-13, with room for the other lengths that packages have
BARCODE = r"^[0-9]{8,14}$"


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
    # Set once, when the product is saved. Fixing the product later doesn't change it
    barcode: str | None = Field(default=None, pattern=BARCODE)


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


class OwnFoodPublic(UserFoodPublic):
    barcode: str | None


class BarcodeProduct(BaseModel):
    """What Open Food Facts says about a barcode, for 100 grams. None: it doesn't say."""

    name: str
    unit_grams: float | None
    kcal: float | None
    protein_g: float | None
    carbs_g: float | None
    fat_g: float | None
    saturated_fat_g: float | None
    sugars_g: float | None
    fiber_g: float | None
    sodium_mg: float | None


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
