"""The analysis of a set's video. Only numbers and short codes: the video never leaves the phone."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

from schemas.common import Input

# What can be wrong in one rep. The words for each code are in the frontend
Fault = Literal[
    "depth", "lockout", "lean", "fastDown", "short",
    "curlDrift", "curlTop", "curlBottom", "pressBottom", "pressTop", "hingeKnees", "hingeDepth",
]


class AnalysisIn(Input):
    # One list per rep, in order. An empty list: nothing was found in that rep
    reps: list[Annotated[list[Fault], Field(max_length=6)]] = Field(min_length=1, max_length=100)
    # False: the technique of this exercise isn't checked yet, so an empty list doesn't mean "good"
    checked: bool


class SetAnalysisOut(BaseModel):
    """One working set of the exercise in the same workout."""

    set_id: int
    # None: this set wasn't filmed
    reps: list[list[str]] | None
    checked: bool


class AnalysisContext(BaseModel):
    """What the result screen shows around one set."""

    # The working sets of this exercise in the same workout, in order
    sets: list[SetAnalysisOut]
    # The faults found in the last earlier workout where this exercise was filmed, each once
    previous: list[str]
