"""What hurts."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from schemas.common import Input

# Where it hurts. Coarse on purpose: the coach reads it as "no exercises that load this", not as a diagnosis
BodyArea = Literal["neck", "shoulder", "elbow", "wrist", "upper_back", "lower_back", "hip", "knee", "ankle"]


class InjuryCreate(Input):
    """What a client sends to say something hurts. The owner and the time are set by the server."""

    area: BodyArea


class InjuryPublic(BaseModel):
    """An injury as its owner sees it."""

    id: int
    area: BodyArea
    started_at: datetime
