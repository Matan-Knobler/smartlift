"""The progress graph of one exercise: a point for every training day, and the line over them.

The line shows at each point the best of the last 28 days, so a lighter day doesn't read as getting weaker."""

from datetime import datetime, timedelta
from typing import Literal, NamedTuple

WINDOW = timedelta(days=28)
# Workouts that start within this time of each other are one training day. Hours and not dates, because
# the server doesn't know when midnight is for the user
SAME_DAY = timedelta(hours=12)
# The formula gets less accurate the higher the reps, so a longer set is scored as this many
MAX_SCORED_REPS = 15
# The last 28 days are compared with the 28 before them, and a smaller change than this is no change
SAME_WITHIN = 0.025


class SetDone(NamedTuple):
    """One working set of the exercise, from a finished workout."""

    workout_id: int
    when: datetime
    weight_kg: float
    reps: int
    # The trainee said they were tired or sick in that workout
    easy_day: bool = False
    # It broke the user's record, the same mark that shows the trophy in the history
    record: bool = False


class RecordSet(NamedTuple):
    weight_kg: float
    reps: int


class Point(NamedTuple):
    """The best set of one training day in the exercise."""

    when: datetime
    weight_kg: float
    reps: int
    # What sets are compared by. Never shown: the screen shows the weight and reps that were really done
    score: float
    # About the whole workout, not only about the best set
    easy_day: bool = False
    # The set that broke the record, which is not always the best one. Empty when none did
    record: RecordSet | None = None


class Graph(NamedTuple):
    """What the height of the graph measures, and the best set of each training day, oldest first."""

    kind: Literal["weight", "reps"]
    points: list[Point]


def estimated_strength(weight_kg: float, reps: int) -> float:
    """Puts different weights and reps on one scale (Epley's formula), good enough up to about 15 reps."""
    return weight_kg * (1 + reps / 30)


def join_same_day(points: list[Point]) -> list[Point]:
    """One point for all the workouts of a training day, the best of them. The points must be oldest first.

    Without this, two workouts on one day would draw a line that goes straight up."""
    days: list[Point] = []
    started = None
    for point in points:
        if started is None or point.when - started >= SAME_DAY:
            days.append(point)
            started = point.when
            continue
        earlier = days[-1]
        better = max(earlier, point, key=lambda p: (p.score, p.reps))
        # A record is kept also when the best set was in the other workout
        days[-1] = better._replace(record=point.record or earlier.record)
    return days


def best_of_each_day(sets: list[SetDone]) -> Graph:
    """The latest workout decides the kind: with any added weight it is a weight graph, otherwise a reps
    graph. Only sets of that kind are drawn, because the two can't share one axis."""
    if not sets:
        return Graph("weight", [])
    latest = max(sets, key=lambda s: s.when).workout_id
    weighted = any(s.weight_kg > 0 for s in sets if s.workout_id == latest)

    # Collected before the other kind is left out, so a record isn't lost with its set
    # When more than one set of a workout broke it, the last one is kept
    recorded = {s.workout_id: RecordSet(s.weight_kg, s.reps) for s in sets if s.record}
    best: dict[int, Point] = {}
    for done in sets:
        if (done.weight_kg > 0) != weighted:
            continue
        score = estimated_strength(done.weight_kg, min(done.reps, MAX_SCORED_REPS)) if weighted else done.reps
        point = Point(done.when, done.weight_kg, done.reps, score, done.easy_day, recorded.get(done.workout_id))
        current = best.get(done.workout_id)
        # Of two sets that score the same (both over the cap), the one with more reps is the better one
        if current is None or (point.score, point.reps) > (current.score, current.reps):
            best[done.workout_id] = point
    return Graph("weight" if weighted else "reps", join_same_day(sorted(best.values(), key=lambda p: p.when)))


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


def trend(points: list[Point], now: datetime) -> Literal["up", "same", "down"] | None:
    """Where the line stands today against where it stood 28 days ago.

    None when there is nothing to compare: no workout in one of the two periods."""
    lately = [p.score for p in points if p.when >= now - WINDOW]
    before = [p.score for p in points if now - 2 * WINDOW <= p.when < now - WINDOW]
    if not lately or not before:
        return None
    # Rounded, or exactly 2.5% would come out as 2.5000000000001% and count as a change
    change = round(max(lately) / max(before) - 1, 6)
    if change > SAME_WITHIN:
        return "up"
    return "down" if change < -SAME_WITHIN else "same"
