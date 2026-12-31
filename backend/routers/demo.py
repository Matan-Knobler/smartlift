"""Trying the app without signing up. Each visitor gets a trainee and a coach of their own,
filled with made-up data, and both are deleted after a day."""

import logging
import secrets
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Cookie, Depends, HTTPException, Response
from pydantic import Field
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, func, select

from auth import get_current_user, set_login_cookie, user_from_token
from database import get_session
from demo_accounts import DEMO_DOMAIN, LIFETIME, is_demo
from demo_data import fill_demo
from models import User
from routers.account import delete_user_data
from schemas import UserPublic
from schemas.common import Input
from security import UNUSABLE_HASH

router = APIRouter()
log = logging.getLogger("demo")

# Far more visitors than expected, and a script that opens demos stops here
DEMOS_PER_HOUR = 30
# Each demo is about a thousand rows, and the free database is small. Above this the oldest one goes
DEMOS_AT_ONCE = 100
# So one request never spends long on cleaning
DELETED_PER_REQUEST = 5

# Every demo address starts with its side, then the random part that the two of a pair share
TRAINEE, COACH = "trainee.", "coach."


class DemoIn(Input):
    """Taking a body makes the request JSON, which another site can't send without the browser asking us first."""

    language: Literal["he", "en"] = "he"
    # The visitor's own date, so "today" on the screen has the breakfast
    today: date = Field(strict=False)


def demo_trainees(*columns):
    return select(*columns).where(col(User.email).like(f"{TRAINEE}%{DEMO_DOMAIN}"))


def partner_email(email: str) -> str:
    if email.startswith(TRAINEE):
        return COACH + email.removeprefix(TRAINEE)
    return TRAINEE + email.removeprefix(COACH)


def delete_pairs(session: Session, emails: list[str]) -> None:
    """Deletes demo trainees and their coaches, one pair in each transaction."""
    for email in emails:
        try:
            for address in (email, partner_email(email)):
                user_id = session.exec(select(User.id).where(User.email == address)).first()
                if user_id is not None:
                    delete_user_data(session, user_id)
            session.commit()
        except IntegrityError:
            # Someone is using it at this moment. The next cleaning gets it
            session.rollback()
            log.info("A demo was in use and stays for now")


def delete_old_demos(session: Session, most: int = DELETED_PER_REQUEST) -> None:
    expired_before = datetime.now(timezone.utc) - LIFETIME
    emails = session.exec(
        demo_trainees(User.email).where(User.created_at <= expired_before).order_by(col(User.created_at)).limit(most)
    ).all()
    delete_pairs(session, list(emails))


def make_room(session: Session) -> None:
    """Refuses when too many demos were opened in the last hour. Deletes old ones to stay under the total."""
    hour_ago = datetime.now(timezone.utc) - timedelta(hours=1)
    if session.exec(demo_trainees(func.count()).where(User.created_at >= hour_ago)).one() >= DEMOS_PER_HOUR:
        raise HTTPException(status_code=429, detail="Too many demos right now, try again later")
    delete_old_demos(session)
    too_many = session.exec(demo_trainees(func.count())).one() - DEMOS_AT_ONCE + 1
    if too_many > 0:
        oldest = session.exec(demo_trainees(User.email).order_by(col(User.created_at)).limit(too_many)).all()
        delete_pairs(session, list(oldest))


@router.post(
    "/demo",
    status_code=201,
    response_model=UserPublic,
    responses={200: {"description": "Already logged in"}, 429: {"description": "Too many demos right now"}},
)
def start_demo(
    body: DemoIn,
    response: Response,
    access_token: str | None = Cookie(default=None),
    session: Session = Depends(get_session),
):
    # Someone who is logged in stays in their own account
    current = user_from_token(session, access_token)
    if current is not None:
        response.status_code = 200
        return current
    make_room(session)
    now = datetime.now(timezone.utc)
    # A date far from the real one would put the history in the future
    today = max(now.date() - timedelta(days=1), min(body.today, now.date() + timedelta(days=1)))
    pair = secrets.token_hex(8)
    trainee, coach = (
        User(email=f"{side}{pair}{DEMO_DOMAIN}", hashed_password=UNUSABLE_HASH, role=role, created_at=now)
        for side, role in ((TRAINEE, "trainee"), (COACH, "coach"))
    )
    session.add_all([trainee, coach])
    session.flush()
    fill_demo(session, trainee, coach, body.language, today)
    session.commit()
    session.refresh(trainee)
    set_login_cookie(response, trainee)
    return trainee


@router.post("/demo/switch", response_model=UserPublic, responses={403: {"description": "Not a demo"}})
def switch_side(
    to: Literal["trainee", "coach"],
    response: Response,
    user: User = Depends(get_current_user),
    session: Session = Depends(get_session),
):
    """Moves a demo visitor between the trainee and the coach of the same pair, and nowhere else."""
    if not is_demo(user.email):
        raise HTTPException(status_code=403, detail="Only in a demo")
    # The request says where to go, so sending it twice ends on the same side
    if not user.email.startswith(f"{to}."):
        user = session.exec(select(User).where(User.email == partner_email(user.email))).first()
        if user is None:
            raise HTTPException(status_code=404, detail="The demo ended")
    set_login_cookie(response, user)
    return user
