"""A trainee's injuries: marking where it hurts, and saying it stopped. The coach sees them in the coach-link list."""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Path
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select

from auth import get_current_user
from database import MAX_ID, get_session
from limits import INJURIES_PER_DAY, check_daily_limit
from models import Injury, User
from schemas import InjuryCreate, InjuryPublic

router = APIRouter()


@router.post("/injuries", status_code=201, response_model=InjuryPublic)
def mark_injury(
    request: InjuryCreate,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    check_daily_limit(session, Injury, Injury.user_id == user.id, limit=INJURIES_PER_DAY, saved_at=Injury.started_at)
    injury = Injury(user_id=user.id, area=request.area, started_at=datetime.now(timezone.utc))
    session.add(injury)
    try:
        session.commit()
    except IntegrityError:
        # The index on open injuries refused it, so this is right even for two requests at the same moment
        session.rollback()
        raise HTTPException(status_code=409, detail="This area is already marked")
    return injury


@router.get("/injuries", response_model=list[InjuryPublic])
def list_injuries(
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Only the ones that still hurt."""
    return session.exec(
        select(Injury)
        .where(Injury.user_id == user.id, col(Injury.resolved_at).is_(None))
        .order_by(col(Injury.started_at), col(Injury.id))
    ).all()


@router.post("/injuries/{injury_id}/resolve", status_code=204)
def resolve_injury(
    injury_id: int = Path(ge=1, le=MAX_ID),
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    injury = session.get(Injury, injury_id)
    # Someone else's injury looks the same as one that doesn't exist
    if injury is None or injury.user_id != user.id:
        raise HTTPException(status_code=404, detail="Injury not found")
    # Resolving twice keeps the first time
    if injury.resolved_at is None:
        injury.resolved_at = datetime.now(timezone.utc)
        session.add(injury)
        session.commit()
