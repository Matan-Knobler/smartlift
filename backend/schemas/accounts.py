"""Signing up, logging in and passwords."""

from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, EmailStr, Field, field_validator

from common_passwords import is_common_password
from schemas.common import Input


def refuse_common(value: str) -> str:
    if is_common_password(value):
        raise ValueError("This password is too common")
    return value


# The rules for choosing a password. Only for a new one, so an old account with a weak password can still log in.
# The maximum stops a huge string from slowing down the deliberately slow hashing
NewPassword = Annotated[str, Field(min_length=8, max_length=128), AfterValidator(refuse_common)]


class SignUpCodeRequest(Input):
    """Asks for a code to open an account. The password is only checked here, so a refused one is
    told before the email is sent. It isn't kept."""

    email: EmailStr = Field(max_length=254)
    password: NewPassword
    language: Literal["he", "en"] = "he"

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, value: str) -> str:
        return value.lower()


class SignUpCodeAsked(BaseModel):
    """What the browser sends back together with the emailed code."""

    request_id: str


class UserCreate(Input):
    """What a client sends to sign up. The password arrives as typed and is hashed before saving."""

    email: EmailStr = Field(max_length=254)
    password: NewPassword
    role: Literal["trainee", "coach"]
    # Needed only when the site asks for an emailed code
    request_id: str | None = Field(default=None, max_length=100)
    code: str | None = Field(default=None, pattern=r"^[0-9]{8}$")

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, value: str) -> str:
        """Matan@Gmail.com and matan@gmail.com are the same person, so they must be one account."""
        return value.lower()


class UserPublic(BaseModel):
    """What the API returns about a user. Never the password hash."""

    id: int
    email: str
    role: str
    # A coach's own code, to show and share. These replies only ever go to the user themself
    coach_code: str | None


class AccountDelete(Input):
    """What a client sends to delete the account: the password, to prove it is really the owner."""

    password: str = Field(max_length=128)


class PasswordChange(Input):
    """The password now, to prove it is really the owner, and the one to use from now on."""

    current_password: str = Field(max_length=128)
    new_password: NewPassword


class PasswordResetRequest(Input):
    """Asks for an email with a code to choose a new password, in the language of the screen."""

    email: EmailStr = Field(max_length=254)
    language: Literal["he", "en"] = "he"

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, value: str) -> str:
        """Saved in lowercase on sign-up, so it must be compared in lowercase."""
        return value.lower()


class PasswordResetAsked(BaseModel):
    """What the browser sends back together with the emailed code."""

    request_id: str


class PasswordResetConfirm(Input):
    """The emailed code, and the password to use from now on."""

    request_id: str = Field(max_length=100)
    code: str = Field(pattern=r"^[0-9]{8}$")
    new_password: NewPassword


class LoginRequest(Input):
    """What a client sends to log in."""

    email: EmailStr = Field(max_length=254)
    password: str = Field(max_length=128)

    @field_validator("email")
    @classmethod
    def lowercase_email(cls, value: str) -> str:
        """Saved lowercase at sign-up, so it must be looked up lowercase too."""
        return value.lower()
