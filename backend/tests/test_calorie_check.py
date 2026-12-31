import pytest

from calorie_check import has_enough_data, kcal_change


@pytest.mark.parametrize(
    "day, weighings, over, food_days, enough",
    [
        (27, 12, 26, 25, False),  # too early
        (28, 4, 21, 20, True),
        (28, 4, 6, 20, False),  # all in one week: no trend
        (28, 3, 21, 20, False),
        (28, 4, 21, 19, False),
        (42, 5, 35, 30, False),
        (42, 6, 35, 30, True),
    ],
)
def test_enough_data(day, weighings, over, food_days, enough):
    assert has_enough_data(day, weighings, over, food_days) is enough


@pytest.mark.parametrize(
    "goal, rate, day, weighings, wanted, change",
    [
        ("bulk", 0.003, 28, 12, 2900, 0),  # inside the range
        ("bulk", 0.0, 28, 12, 2600, 0),  # off by exactly 0.25%: not far enough
        ("bulk", -0.001, 28, 12, 2900, 100),
        ("bulk", -0.001, 28, 4, 2900, 0),  # weighs once a week: needs to be off by more
        ("bulk", -0.003, 28, 4, 2900, 100),
        ("bulk", 0.0, 42, 6, 2900, 150),
        ("cut", -0.015, 42, 6, 2580, 100),  # losing too fast
        ("cut", 0.0, 42, 6, 2350, -150),
        ("maintain", 0.004, 42, 6, 2450, -50),
        ("bulk", 0.0, 42, 6, 2300, 0),  # ate under the target: not gaining is no reason to lower it
    ],
)
def test_kcal_change(goal, rate, day, weighings, wanted, change):
    assert kcal_change(goal, rate, day, weighings, wanted, current=2500) == change
