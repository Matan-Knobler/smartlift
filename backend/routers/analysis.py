"""Saving what a video of a set showed, and reading it back with the sets around it."""

from fastapi import APIRouter, Depends, Path
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from auth import get_current_user
from database import MAX_ID, get_session
from models import SetAnalysis, User, WorkoutSet
from routers.sets import get_own_set
from schemas.analysis import AnalysisContext, AnalysisIn

router = APIRouter()

NOT_FOUND = {404: {"description": "Set not found"}}


@router.put("/sets/{set_id}/analysis", status_code=204, responses=NOT_FOUND)
def save_analysis(
    body: AnalysisIn,
    set_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    get_own_set(session, user, set_id)
    session.merge(SetAnalysis(set_id=set_id, reps=body.reps, checked=body.checked))
    try:
        session.commit()
    except IntegrityError:
        # Saved twice at the same moment: the second one takes the place of the first
        session.rollback()
        session.merge(SetAnalysis(set_id=set_id, reps=body.reps, checked=body.checked))
        session.commit()


@router.get("/sets/{set_id}/analysis", response_model=AnalysisContext, responses=NOT_FOUND)
def get_analysis(
    set_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    one = get_own_set(session, user, set_id)
    mine = (
        WorkoutSet.user_id == user.id,
        WorkoutSet.exercise_id == one.exercise_id,
        col(WorkoutSet.warmup).is_(False),
    )
    # The sets of this workout, each with its analysis if it has one
    rows = session.exec(
        select(WorkoutSet.id, SetAnalysis)
        .join(SetAnalysis, col(SetAnalysis.set_id) == WorkoutSet.id, isouter=True)
        .where(*mine, WorkoutSet.workout_id == one.workout_id)
        .order_by(col(WorkoutSet.id))
    ).all()
    # The newest earlier workout that has an analysis of this exercise. Workout ids grow with time
    earlier = (
        select(WorkoutSet.workout_id)
        .join(SetAnalysis, col(SetAnalysis.set_id) == WorkoutSet.id)
        .where(*mine, WorkoutSet.workout_id < one.workout_id)
        .order_by(col(WorkoutSet.workout_id).desc())
        .limit(1)
        .scalar_subquery()
    )
    before = session.exec(
        select(SetAnalysis)
        .join(WorkoutSet, col(SetAnalysis.set_id) == WorkoutSet.id)
        .where(*mine, WorkoutSet.workout_id == earlier)
    ).all()
    return {
        "sets": [
            {"set_id": id, "reps": found.reps if found else None, "checked": bool(found and found.checked)}
            for id, found in rows
        ],
        "previous": sorted({fault for found in before for rep in found.reps for fault in rep}),
    }
