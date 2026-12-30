"""What every request body starts from."""

from datetime import datetime, timezone
from typing import Annotated

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

# Any text without the NUL character (code 0). SQLite accepts it, PostgreSQL text can't hold it
NO_NUL = r"^[^\x00]*$"


# A time from the address bar. A year like 1 or 9999 overflows when it is moved to UTC, and the server answered 500
QueryTime = Annotated[AwareDatetime, Field(ge=datetime(1900, 1, 1, tzinfo=timezone.utc), le=datetime(9000, 1, 1, tzinfo=timezone.utc))]


class Input(BaseModel):
    """The rules for everything a client sends. Every request body starts from here."""

    # strict: no silent type conversion ("5" is rejected, not turned into 5)
    # forbid: unknown fields like "id" are rejected, not silently ignored
    model_config = ConfigDict(strict=True, extra="forbid")


class TextInput(Input):
    """A body with names or notes: spaces around a text are dropped. Not for passwords, where a space counts."""

    model_config = ConfigDict(str_strip_whitespace=True)
