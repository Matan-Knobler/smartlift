import random
from datetime import datetime, timedelta

from progress_curve import WINDOW, Point, best_lately, estimated_strength

START = datetime(2026, 1, 1, 18, 0)


def point(day: int, weight_kg: float, reps: int) -> Point:
    return Point(START + timedelta(days=day), weight_kg, reps, estimated_strength(weight_kg, reps))


def shown(points: list[Point]) -> list[tuple[float, int]]:
    return [(best.weight_kg, best.reps) for best in best_lately(points)]


def test_no_points_no_line():
    assert best_lately([]) == []


def test_more_weight_for_fewer_reps_does_not_drop_the_line():
    assert shown([point(0, 60, 12), point(7, 62.5, 8)]) == [(60, 12), (60, 12)]


def test_a_set_counts_for_28_days_and_not_for_29():
    assert shown([point(0, 100, 5), point(28, 80, 5)])[-1] == (100, 5)
    assert shown([point(0, 100, 5), point(29, 80, 5)])[-1] == (80, 5)


def test_of_two_equal_sets_the_newer_is_shown():
    first, second = point(0, 60, 10), point(7, 60, 10)
    assert best_lately([first, second])[-1] is second


def test_same_line_as_looking_over_the_whole_history():
    chance = random.Random(1)
    for _ in range(500):
        day, points = 0, []
        for _ in range(chance.randint(1, 40)):
            day += chance.choice([0, 1, 3, 7, 28, 29, 40])
            points.append(point(day, chance.choice([40, 42.5, 45]), chance.randint(5, 12)))
        expected = [
            max((p for p in points[:i + 1] if p.when >= now.when - WINDOW), key=lambda p: p.score).score
            for i, now in enumerate(points)
        ]
        assert [best.score for best in best_lately(points)] == expected
