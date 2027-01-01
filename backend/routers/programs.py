"""Training programs: a coach sends one to a linked trainee, and every user can build their own.

A coach trains too, so their own plan is saved like anyone's: trainee_id means "who trains by this plan"."""

from collections import defaultdict
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy import func, or_, update
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, delete, select

from routers.alternatives import is_gentle, pain_reports
from auth import get_current_user
from routers.coaching import get_coached_trainee, require_role
from database import MAX_ID, get_session
from limits import PROGRAM_SAVES_PER_DAY, check_daily_limit
from models import CoachLink, Exercise, ExerciseSwap, Injury, Program, ProgramDay, ProgramExercise, User, Workout, WorkoutSet, WorkoutSwap
from schemas import (
    DayDone,
    InjuryMark,
    PainReport,
    PlaceSwap,
    ProgramDayPublic,
    ProgramExercisePublic,
    ProgramIn,
    ProgramPublic,
    SwapIn,
    WorkoutPlanIn,
)
from routers.workouts import get_own_workout

router = APIRouter()


def same_side(coach_id: int | None):
    """Plans from this coach, or the trainee's own when coach_id is None.

    An empty coach is not equal to an empty coach in SQL, so "no coach" is asked with is_(None)."""
    return col(Program.coach_id).is_(None) if coach_id is None else Program.coach_id == coach_id


def refuse_new_injuring(session: Session, trainee_id: int, coach_id: int | None, wanted: set[int]) -> None:
    """Refuses to add an exercise that loads an injured area, unless it is on the gentle list.

    What is already in the current plan may stay, so an injury never forces anyone to delete it."""
    kept = set(session.exec(
        select(ProgramExercise.exercise_id)
        .join(ProgramDay, col(ProgramDay.id) == ProgramExercise.day_id)
        .join(Program, col(Program.id) == ProgramDay.program_id)
        .where(Program.trainee_id == trainee_id, same_side(coach_id), col(Program.replaced_at).is_(None))
    ))
    marks = injury_marks(session, trainee_id, wanted - kept)
    if any(not mark.caution for mark in marks):
        raise HTTPException(status_code=422, detail="This exercise loads an injured area")


def injury_marks(session: Session, trainee_id: int, exercise_ids: set[int] | None = None) -> list[InjuryMark]:
    """What the injuries open right now mean for these exercises, or for the whole library when none are named.

    Saving a plan and the screen that builds it both ask here, so they can't disagree."""
    blocked = blocking_areas(session, trainee_id, exercise_ids)
    if not blocked:
        return []
    exercises = session.exec(select(Exercise).where(col(Exercise.id).in_(blocked)))
    return [
        InjuryMark(
            exercise_id=exercise.id,
            areas=blocked[exercise.id],
            caution=is_gentle(exercise, set(blocked[exercise.id])),
        )
        for exercise in exercises
    ]


def replace_program(session: Session, trainee_id: int, coach_id: int | None, body: ProgramIn) -> Program:
    """Saves a plan as the current one of this trainee from this coach, or their own when coach_id is None.

    The old current plan is marked as replaced and the new one saved in the same transaction,
    so nobody sees a plan that is half changed, and a failure leaves the old plan as it was."""
    wanted = {item.exercise_id for day in body.days for item in day.exercises}
    # One query for all the exercises, however many there are
    found = set(session.exec(select(Exercise.id).where(col(Exercise.id).in_(wanted))))
    if found != wanted:
        raise HTTPException(status_code=422, detail="Unknown exercise")
    refuse_new_injuring(session, trainee_id, coach_id, wanted)
    # Every save keeps the old plan as history, so saving in a loop would fill the database.
    # Counted per side: a coach's saves don't use up the trainee's own, or the other way round
    check_daily_limit(session, Program, Program.trainee_id == trainee_id, same_side(coach_id),
                      limit=PROGRAM_SAVES_PER_DAY)

    now = datetime.now(timezone.utc)
    try:
        # One statement, no matter whether there is an old plan. It runs before the insert below,
        # because the index allows only one current plan
        session.exec(
            update(Program)
            .where(Program.trainee_id == trainee_id, same_side(coach_id), col(Program.replaced_at).is_(None))
            .values(replaced_at=now)
        )
        program = Program(trainee_id=trainee_id, coach_id=coach_id, name=body.name, created_at=now)
        session.add(program)
        session.flush()  # gives the program its id
        days = [ProgramDay(program_id=program.id, position=i, name=day.name) for i, day in enumerate(body.days)]
        session.add_all(days)
        session.flush()  # gives the days their ids
        session.add_all(
            ProgramExercise(
                day_id=saved_day.id,
                position=position,
                exercise_id=item.exercise_id,
                sets=item.sets,
                reps=item.reps,
                reps_max=item.reps_max,
                weight_kg=item.weight_kg,
                note=item.note,
            )
            for saved_day, day in zip(days, body.days)
            for position, item in enumerate(day.exercises)
        )
        session.commit()
    except IntegrityError:
        # The index on current plans refused it, so this is right even for two requests at the same moment
        session.rollback()
        raise HTTPException(status_code=409, detail="The program was changed at the same time, try again")
    return program


def blocking_areas(session: Session, trainee_id: int, exercise_ids: set[int] | None) -> dict[int, list[str]]:
    """For each of these exercises (None: every exercise) that loads an area hurting right now: which areas, by exercise id.

    Asked on every read and never saved, so a plan is back to normal once the injury is over."""
    injured = set(session.exec(
        select(Injury.area).where(Injury.user_id == trainee_id, col(Injury.resolved_at).is_(None))
    ))
    if not injured:
        return {}
    query = select(Exercise.id, Exercise.loads_areas)
    if exercise_ids is not None:
        query = query.where(col(Exercise.id).in_(exercise_ids))
    rows = session.exec(query)
    return {
        exercise_id: [area for area in loads if area in injured]
        for exercise_id, loads in rows
        if injured.intersection(loads)
    }


def active_swaps(session: Session, trainee_id: int, blocked: dict[int, list[str]]) -> dict[int, int]:
    """What the trainee does instead of each blocked exercise, by exercise id. Only a swap that is still right:
    chosen during an injury that is still open, for an exercise that a newer injury didn't block too."""
    if not blocked:
        return {}
    swaps = session.exec(
        select(ExerciseSwap).where(ExerciseSwap.user_id == trainee_id, col(ExerciseSwap.exercise_id).in_(blocked))
    ).all()
    if not swaps:
        return {}
    since = dict(session.exec(
        select(Injury.area, Injury.started_at).where(Injury.user_id == trainee_id, col(Injury.resolved_at).is_(None))
    ).all())
    refused = {
        mark.exercise_id
        for mark in injury_marks(session, trainee_id, {swap.swap_exercise_id for swap in swaps})
        if not mark.caution
    }
    return {
        swap.exercise_id: swap.swap_exercise_id
        for swap in swaps
        if swap.swap_exercise_id not in refused
        and swap.created_at >= min(since[area] for area in blocked[swap.exercise_id])
    }


def finished_positions(
    items: list[ProgramExercisePublic], logged: dict[int, int], marked: list[int], swaps: dict[int, int]
) -> list[int]:
    """The places of a day's exercises that are done: all the planned sets were logged, or marked by hand.

    swaps is what this workout did instead, by place. An exercise that appears twice in the day fills its first
    place before the second. The screen counts by the same rules, in plan.ts."""
    left = dict(logged)
    finished = []
    for position, item in enumerate(items):
        needed = item.sets
        # Sets of the exercise done instead of it count as well
        for exercise_id in (item.exercise_id, item.swap_exercise_id, swaps.get(position)):
            used = min(needed, left.get(exercise_id, 0))
            left[exercise_id] = left.get(exercise_id, 0) - used
            needed -= used
        if needed == 0 or position in marked:
            finished.append(position)
    return finished


def last_workouts(session: Session, day_ids: list[int]) -> dict[int, tuple[Workout, dict[int, int], dict[int, int]]]:
    """For each of these days, the newest workout that followed it, how many sets of each exercise it had,
    and what it did instead of the planned exercises, by their place in the day."""
    newest = select(func.max(Workout.id)).where(col(Workout.program_day_id).in_(day_ids)).group_by(col(Workout.program_day_id))
    workouts = session.exec(select(Workout).where(col(Workout.id).in_(newest))).all()
    logged = defaultdict(dict)
    for workout_id, exercise_id, count in session.exec(
        select(WorkoutSet.workout_id, WorkoutSet.exercise_id, func.count())
        .where(col(WorkoutSet.workout_id).in_([workout.id for workout in workouts]), col(WorkoutSet.warmup).is_(False))
        .group_by(col(WorkoutSet.workout_id), col(WorkoutSet.exercise_id))
    ):
        logged[workout_id][exercise_id] = count
    swaps = defaultdict(dict)
    for swap in session.exec(select(WorkoutSwap).where(col(WorkoutSwap.workout_id).in_([workout.id for workout in workouts]))):
        swaps[swap.workout_id][swap.position] = swap.exercise_id
    return {workout.program_day_id: (workout, logged[workout.id], swaps[workout.id]) for workout in workouts}


def day_keys(days: list[ProgramDay]) -> dict[int, tuple[int, str, int]]:
    """What stays the same about a day when its plan is saved again: the plan, the name,
    and which one of that name it is. days must be ordered by plan and position."""
    seen = defaultdict(int)
    keys = {}
    for day in days:
        keys[day.id] = (day.program_id, day.name, seen[day.program_id, day.name])
        seen[day.program_id, day.name] += 1
    return keys


def renamed(session, days, unmatched, trained, items, coach_of, keys, sides) -> dict[int, Workout]:
    """For days that no old day has by name: the newest workout of an old day with exactly the same exercises,
    whose name is no longer in the plan. One workout goes to one day."""
    if not unmatched or not trained:
        return {}
    still_here = {(day.program_id, day.name) for day in days}
    program_of = {coach_id: program_id for program_id, coach_id in sides.items()}
    now = defaultdict(set)
    for day_id, exercise_id in session.exec(
        select(ProgramExercise.day_id, ProgramExercise.exercise_id)
        .where(col(ProgramExercise.day_id).in_([day.id for day in unmatched]))
    ):
        now[day_id].add(exercise_id)
    free = [
        workout for workout in reversed(trained)
        if (program_of.get(coach_of[workout.program_day_id]), keys[workout.program_day_id][1]) not in still_here
    ]
    found = {}
    for day in unmatched:
        for workout in free:
            if (coach_of[workout.program_day_id] == sides[day.program_id]
                    and {item.exercise_id for item in items[workout.program_day_id]} == now[day.id]):
                found[day.id] = workout
                free.remove(workout)
                break
    return found


def carried_over(
    session: Session, programs: list[Program], days: list[ProgramDay]
) -> dict[int, tuple[Workout, set[int], set[int]]]:
    """For days that no workout followed yet: the last finished workout of the same day in an older
    version of the plan, with the exercises finished in it and the exercises that old day had.
    A day is the same one by its name, or, when it was renamed, by having exactly the same exercises.

    Saving a plan makes new days, so without this "last done" would start over after every edit."""
    if not days:
        return {}
    sides = {program.id: program.coach_id for program in programs}
    old_days = session.exec(
        select(ProgramDay, Program.coach_id)
        .join(Program, col(Program.id) == ProgramDay.program_id)
        # Only plans that were trained by, so a long history of edits isn't read
        .where(Program.trainee_id == programs[0].trainee_id, col(Program.replaced_at).is_not(None),
               col(Program.id).in_(
                   select(ProgramDay.program_id)
                   .join(Workout, col(Workout.program_day_id) == ProgramDay.id)
                   .where(col(Workout.ended_at).is_not(None))))
        .order_by(col(ProgramDay.program_id), col(ProgramDay.position))
    ).all()
    if not old_days:
        return {}
    keys = day_keys([day for day, _ in old_days])
    coach_of = {day.id: coach_id for day, coach_id in old_days}
    newest = (
        select(func.max(Workout.id))
        .where(col(Workout.program_day_id).in_(list(keys)), col(Workout.ended_at).is_not(None))
        .group_by(col(Workout.program_day_id))
    )
    latest = {}
    # For each old day that was trained: its last workout
    trained = session.exec(select(Workout).where(col(Workout.id).in_(newest)).order_by(col(Workout.id))).all()
    for workout in trained:
        _, name, occurrence = keys[workout.program_day_id]
        latest[coach_of[workout.program_day_id], name, occurrence] = workout
    current = day_keys(days)
    found = {}
    for day in days:
        _, name, occurrence = current[day.id]
        workout = latest.get((sides[day.program_id], name, occurrence))
        if workout is not None:
            found[day.id] = workout
    items = defaultdict(list)
    for item in session.exec(select(ProgramExercise)
                             .where(col(ProgramExercise.day_id).in_([workout.program_day_id for workout in trained]))
                             .order_by(col(ProgramExercise.day_id), col(ProgramExercise.position))):
        items[item.day_id].append(ProgramExercisePublic.model_validate(item, from_attributes=True))
    found.update(renamed(session, days, [day for day in days if day.id not in found], trained, items, coach_of, keys, sides))
    if not found:
        return {}
    ids = [workout.id for workout in found.values()]
    logged, swaps = defaultdict(dict), defaultdict(dict)
    for workout_id, exercise_id, count in session.exec(
        select(WorkoutSet.workout_id, WorkoutSet.exercise_id, func.count())
        .where(col(WorkoutSet.workout_id).in_(ids), col(WorkoutSet.warmup).is_(False))
        .group_by(col(WorkoutSet.workout_id), col(WorkoutSet.exercise_id))
    ):
        logged[workout_id][exercise_id] = count
    for swap in session.exec(select(WorkoutSwap).where(col(WorkoutSwap.workout_id).in_(ids))):
        swaps[swap.workout_id][swap.position] = swap.exercise_id
    result = {}
    for day_id, workout in found.items():
        old = items[workout.program_day_id]
        # The places belong to the old day, so they are turned into exercises before the new day counts them
        positions = finished_positions(old, logged[workout.id], workout.marked_done, swaps[workout.id])
        result[day_id] = (workout, {old[position].exercise_id for position in positions}, {item.exercise_id for item in old})
    return result


def fill_in(session: Session, programs: list[Program]) -> list[ProgramPublic]:
    """Adds the days and exercises to these plans, all of one trainee, what an injury blocks and when each day was last done.
    A fixed number of queries, however many plans or days."""
    if not programs:
        return []
    days = session.exec(
        select(ProgramDay)
        .where(col(ProgramDay.program_id).in_([program.id for program in programs]))
        .order_by(col(ProgramDay.program_id), col(ProgramDay.position))
    ).all()
    items = session.exec(
        select(ProgramExercise)
        .where(col(ProgramExercise.day_id).in_([day.id for day in days]))
        .order_by(col(ProgramExercise.day_id), col(ProgramExercise.position))
    ).all()
    blocked = blocking_areas(session, programs[0].trainee_id, {item.exercise_id for item in items})
    swaps = active_swaps(session, programs[0].trainee_id, blocked)
    items_of_day = defaultdict(list)
    for item in items:
        public = ProgramExercisePublic.model_validate(item, from_attributes=True)
        public.blocked_by = blocked.get(item.exercise_id, [])
        public.swap_exercise_id = swaps.get(item.exercise_id)
        items_of_day[item.day_id].append(public)
    last = last_workouts(session, [day.id for day in days])
    older = carried_over(session, programs, [day for day in days if day.id not in last])
    days_of_program = defaultdict(list)
    for day in days:
        public = ProgramDayPublic(id=day.id, name=day.name, exercises=items_of_day[day.id])
        if day.id in last:
            workout, logged, swapped = last[day.id]
            done = len(finished_positions(public.exercises, logged, workout.marked_done, swapped))
            public.last = DayDone(
                workout_id=workout.id,
                started_at=workout.started_at,
                done=done,
                swaps=[PlaceSwap(position=position, exercise_id=other) for position, other in sorted(swapped.items())],
            )
        elif day.id in older:
            workout, finished, old_exercises = older[day.id]
            # A day with none of the same exercises is another day that got the same name
            if old_exercises & {item.exercise_id for item in public.exercises}:
                public.last = DayDone(
                    workout_id=workout.id,
                    started_at=workout.started_at,
                    done=sum(item.exercise_id in finished for item in public.exercises),
                )
        days_of_program[day.program_id].append(public)
    return [
        ProgramPublic(
            id=program.id,
            name=program.name,
            created_at=program.created_at,
            by_coach=program.coach_id is not None,
            days=days_of_program[program.id],
        )
        for program in programs
    ]


# The coach's side: only for a trainee this coach is linked to, like everything under /trainees
@router.post("/trainees/{trainee_id}/programs", status_code=201, response_model=ProgramPublic)
def send_program(
    body: ProgramIn,
    trainee: User = Depends(get_coached_trainee),
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    program = replace_program(session, trainee.id, coach.id, body)
    return fill_in(session, [program])[0]


@router.get("/trainees/{trainee_id}/programs/current", response_model=ProgramPublic | None)
def read_trainee_program(
    trainee: User = Depends(get_coached_trainee),
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    """The plan this coach sent. Empty (not 404) when there is none yet, since the link itself is fine."""
    program = session.exec(
        select(Program).where(
            Program.trainee_id == trainee.id,
            Program.coach_id == coach.id,
            col(Program.replaced_at).is_(None),
        )
    ).first()
    return fill_in(session, [program])[0] if program else None


@router.get("/trainees/{trainee_id}/programs/injury-marks", response_model=list[InjuryMark])
def list_trainee_injury_marks(
    trainee: User = Depends(get_coached_trainee),
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    """By the trainee's injuries, not the coach's."""
    return injury_marks(session, trainee.id)


@router.get("/trainees/{trainee_id}/pain", response_model=list[PainReport])
def list_trainee_pain(
    trainee: User = Depends(get_coached_trainee),
    coach: User = Depends(require_role("coach")),
    session: Session = Depends(get_session),
):
    """What the trainee said hurt, for the injuries that are still open. The newest first."""
    return pain_reports(session, trainee.id)


@router.put(
    "/exercises/{exercise_id}/swap",
    status_code=204,
    responses={409: {"description": "Nothing to replace: the exercise loads no open injury"},
               422: {"description": "The other exercise loads the injury too"}},
)
def save_swap(
    body: SwapIn,
    exercise_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Do another exercise instead of this one, in every plan, until the injury heals."""
    marks = {mark.exercise_id: mark for mark in injury_marks(session, user.id, {exercise_id, body.exercise_id})}
    if exercise_id not in marks:
        raise HTTPException(status_code=409, detail="This exercise loads no open injury")
    other = marks.get(body.exercise_id)
    if session.get(Exercise, body.exercise_id) is None or body.exercise_id == exercise_id or (other and not other.caution):
        raise HTTPException(status_code=422, detail="This exercise can't be the replacement")
    swap = session.exec(
        select(ExerciseSwap).where(ExerciseSwap.user_id == user.id, ExerciseSwap.exercise_id == exercise_id)
    ).first() or ExerciseSwap(user_id=user.id, exercise_id=exercise_id)
    swap.swap_exercise_id = body.exercise_id
    swap.created_at = datetime.now(timezone.utc)
    session.add(swap)
    try:
        session.commit()
    except IntegrityError:
        # Two taps at the same moment. The other one is saved, and that is as good
        session.rollback()


@router.delete("/exercises/{exercise_id}/swap", status_code=204)
def delete_swap(
    exercise_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Back to what the plan says. Nothing to delete is fine too."""
    session.exec(delete(ExerciseSwap).where(ExerciseSwap.user_id == user.id, ExerciseSwap.exercise_id == exercise_id))
    session.commit()


# The user's own side. Coaches train too, so these are open to both roles,
# and each request reads and writes only the logged-in user's own plans
@router.post("/programs", status_code=201, response_model=ProgramPublic)
def save_own_program(
    body: ProgramIn,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    program = replace_program(session, user.id, None, body)
    return fill_in(session, [program])[0]


def current_programs(session: Session, trainee: User) -> list[Program]:
    """The trainee's own plan, and the one from their coach while the link is open.

    The link is asked on every request, so a coach's plan is gone the moment either side
    disconnects. The rows stay, so it is back if the same coach links again."""
    link = session.exec(
        select(CoachLink).where(
            CoachLink.trainee_id == trainee.id,
            col(CoachLink.accepted_at).is_not(None),
            col(CoachLink.ended_at).is_(None),
        )
    ).first()
    own = col(Program.coach_id).is_(None)
    sides = or_(own, Program.coach_id == link.coach_id) if link else own
    return list(
        session.exec(
            select(Program)
            .where(Program.trainee_id == trainee.id, col(Program.replaced_at).is_(None), sides)
            .order_by(col(Program.id))
        ).all()
    )


@router.get("/programs/injury-marks", response_model=list[InjuryMark])
def list_my_injury_marks(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return injury_marks(session, user.id)


@router.get("/programs/current", response_model=list[ProgramPublic])
def list_current_programs(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    return fill_in(session, current_programs(session, user))


@router.put(
    "/workouts/{workout_id}/plan",
    response_model=Workout,
    responses={404: {"description": "Workout not found"}, 409: {"description": "The workout is over"},
               422: {"description": "Not a day of a current plan"}},
)
def follow_plan(
    body: WorkoutPlanIn,
    workout_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Which day this workout follows, and what is marked as done in it. Nothing carries over from another workout."""
    workout = get_own_workout(session, user, workout_id)
    if workout.ended_at is not None:
        raise HTTPException(status_code=409, detail="Workout already ended")
    planned = 0
    if body.program_day_id is not None:
        day = session.get(ProgramDay, body.program_day_id)
        if day is None or day.program_id not in {program.id for program in current_programs(session, user)}:
            raise HTTPException(status_code=422, detail="Not a day of a current plan")
        planned = session.exec(
            select(func.count()).select_from(ProgramExercise).where(ProgramExercise.day_id == day.id)
        ).one()
    if any(position >= planned for position in body.marked_done):
        raise HTTPException(status_code=422, detail="No such exercise in this day")
    if workout.program_day_id != body.program_day_id:
        # A swap is for a place in the day, and in another day that place is another exercise
        session.exec(delete(WorkoutSwap).where(WorkoutSwap.workout_id == workout.id))
    workout.program_day_id = body.program_day_id
    workout.marked_done = sorted(set(body.marked_done))
    session.add(workout)
    session.commit()
    session.refresh(workout)
    return workout
