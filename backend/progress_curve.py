"""The progress graph of one exercise: a point for every workout, and the line over them.

The line shows at each point the best of the last 28 days, so a lighter day doesn't read as getting weaker."""

from datetime import datetime, timedelta
from typing import NamedTuple

WINDOW = timedelta(days=28)


class Point(NamedTuple):
    """The best set of one workout in the exercise."""

    when: datetime
    weight_kg: float
    reps: int
    # What sets are compared by. Never shown: the screen shows the weight and reps that were really done
    score: float


def estimated_strength(weight_kg: float, reps: int) -> float:
    """Puts different weights and reps on one scale (Epley's formula), good enough up to about 15 reps."""
    return weight_kg * (1 + reps / 30)


def best_lately(points: list[Point]) -> list[Point]:
    """For each point, the best one in the 28 days up to it. The points must be oldest first.
    Of two equal ones the newer is taken."""
    line = []
    # The oldest point still inside the window. It only moves forward
    start = 0
    for end, point in enumerate(points):
        while points[start].when < point.when - WINDOW:
            start += 1
        line.append(max(reversed(points[start:end + 1]), key=lambda p: p.score))
    return line
