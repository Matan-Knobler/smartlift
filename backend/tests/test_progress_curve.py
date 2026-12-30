import random
from datetime import datetime, timedelta

from progress_curve import WINDOW, Point, SetDone, best_lately, best_of_each_day, estimated_strength, trend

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


def done(workout: int, weight_kg: float, reps: int) -> SetDone:
    """A set of the workout that many weeks after the first."""
    return SetDone(workout, START + timedelta(weeks=workout), weight_kg, reps)


def drawn(sets: list[SetDone]) -> tuple[str, list[tuple[float, int]]]:
    graph = best_of_each_day(sets)
    return graph.kind, [(p.weight_kg, p.reps) for p in graph.points]


def test_no_sets_no_points():
    assert best_of_each_day([]).points == []


def test_one_point_for_each_day_oldest_first():
    sets = [done(2, 62.5, 8), done(1, 60, 10), done(1, 60, 12), done(2, 40, 10)]
    assert drawn(sets) == ("weight", [(60, 12), (62.5, 8)])


def test_workouts_of_one_day_are_joined_and_a_record_is_kept():
    def at(workout: int, hours: int, weight_kg: float, record: bool = False) -> SetDone:
        return SetDone(workout, START + timedelta(hours=hours), weight_kg, 8, record=record)

    # Morning and evening are one day, and the record of the morning stays with the better evening
    graph = best_of_each_day([at(1, 8, 60, record=True), at(2, 18, 62.5), at(3, 30, 65)])
    assert [(p.weight_kg, p.record) for p in graph.points] == [(62.5, (60, 8)), (65, None)]
    # A day is counted from its first workout, so a row of close ones doesn't join into one long day
    graph = best_of_each_day([at(1, 0, 60), at(2, 11, 60), at(3, 22, 60)])
    assert len(graph.points) == 2


def test_reps_over_15_add_nothing_to_the_score():
    graph = best_of_each_day([done(1, 60, 30), done(2, 80, 10)])
    assert graph.points[0].score == estimated_strength(60, 15) < graph.points[1].score
    # The screen still gets what was really done
    assert graph.points[0].reps == 30


def test_of_two_sets_over_the_cap_the_one_with_more_reps_is_kept():
    assert drawn([done(1, 20, 20), done(1, 20, 17)]) == ("weight", [(20, 20)])
    assert drawn([done(1, 20, 17), done(1, 20, 20)]) == ("weight", [(20, 20)])


def test_without_weight_it_is_a_reps_graph():
    graph = best_of_each_day([done(1, 0, 8), done(1, 0, 6), done(2, 0, 20)])
    assert graph.kind == "reps"
    assert [p.score for p in graph.points] == [8, 20]


def test_the_latest_workout_decides_the_kind_and_the_other_kind_is_left_out():
    added_later = [done(1, 0, 8), done(2, 5, 5)]
    assert drawn(added_later) == ("weight", [(5, 5)])
    back_to_bodyweight = [done(1, 5, 5), done(2, 0, 9)]
    assert drawn(back_to_bodyweight) == ("reps", [(0, 9)])


def test_a_latest_workout_with_both_kinds_is_a_weight_graph():
    assert drawn([done(1, 0, 10), done(1, 5, 5)]) == ("weight", [(5, 5)])


def trend_of(*weights_by_day: tuple[int, float]) -> str | None:
    """The trend on day 100, from one set of 5 on each of the given days."""
    return trend([point(day, weight, 5) for day, weight in weights_by_day], START + timedelta(days=100))


def test_trend_compares_the_last_28_days_with_the_28_before():
    assert trend_of((60, 100), (90, 105)) == "up"
    assert trend_of((60, 100), (90, 95)) == "down"
    assert trend_of((60, 100), (90, 102.5)) == "same"
    assert trend_of((60, 100), (90, 97.5)) == "same"


def test_a_light_day_is_not_a_drop():
    assert trend_of((60, 100), (80, 100), (99, 70)) == "same"


def test_no_trend_without_a_workout_in_both_periods():
    assert trend_of() is None
    assert trend_of((90, 100)) is None
    # Not done for a while: the date in the row says it, and no word is needed
    assert trend_of((50, 100), (60, 105)) is None
