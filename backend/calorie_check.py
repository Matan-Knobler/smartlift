"""When to suggest a change of the daily calorie target, and how big. Plain numbers in and out, no database."""

# Weight change per week as a share of body weight, the range that fits each goal
WEEKLY_RATE = {"bulk": (0.0025, 0.005), "cut": (-0.01, -0.005), "maintain": (-0.0025, 0.0025)}
# How far outside the range a day-28 check has to be. Fewer weighings say less, so they need more
FAR, VERY_FAR = 0.0025, 0.005
MANY_WEIGHINGS = 12


def has_enough_data(day: int, weighings: int, weighed_over_days: int, food_days: int) -> bool:
    min_weighings, min_food_days = (4, 20) if day < 42 else (6, 30)
    return day >= 28 and weighed_over_days >= 21 and weighings >= min_weighings and food_days >= min_food_days


def kcal_change(goal: str, rate: float, day: int, weighings: int, wanted: float, current: float) -> int:
    """How many calories to add to the target (negative: take away). 0 means no suggestion."""
    low, high = WEEKLY_RATE[goal]
    miss = max(low - rate, rate - high, 0)
    if miss == 0:
        return 0
    if day < 42 and miss <= (FAR if weighings >= MANY_WEIGHINGS else VERY_FAR):
        return 0
    limit = 100 if day < 42 else 150
    # In steps of 50, like the target itself
    change = 50 * round(max(-limit, min(limit, wanted - current)) / 50)
    # Too slow can only add food, and too fast can only take away
    return change if (change > 0) == (rate < low) else 0
