import os

from dotenv import load_dotenv

# Every setting is read here, so backend/.env is always loaded before anyone asks for a value
load_dotenv()

# Not a secret, so a default is fine: tests and a fresh checkout work without a .env
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")

MIN_SECRET_KEY_LENGTH = 32


def check_secret_key(key: str) -> str:
    """The key signs every login token. A short or example key is guessable, and anyone who guesses
    it can write a valid token for any user, so the server refuses to start with one."""
    if len(key) < MIN_SECRET_KEY_LENGTH:
        raise RuntimeError(
            f"SECRET_KEY must be at least {MIN_SECRET_KEY_LENGTH} characters. "
            'Generate one: python -c "import secrets; print(secrets.token_hex(32))"'
        )
    return key


# No default on purpose: without a real key the server must refuse to start
SECRET_KEY = check_secret_key(os.environ["SECRET_KEY"])

# Secure cookies only travel over HTTPS. On by default, so a deployed server can't forget it.
# Turned off in the local .env, because localhost has no HTTPS
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true").lower() == "true"

# The Google script that sends our emails (mailer/Code.gs) and the password it asks for.
# Without them "forgot password" says it isn't available, and everything else works
MAIL_URL = os.getenv("MAIL_URL", "")
MAIL_SECRET = os.getenv("MAIL_SECRET", "")

# "true": a new account is opened only with a code sent to its email, so sign-up can't be used to ask who has one.
# Off by default, because the Google script has to know these letters first (mailer/README.md)
SIGNUP_EMAIL_CODE = os.getenv("SIGNUP_EMAIL_CODE", "false").lower() == "true"

# New accounts on the whole site in one hour: far more than this small site gets, and a script stops here.
# The browser tests open many accounts in a few minutes, so there it is higher
SIGN_UPS_PER_HOUR = int(os.getenv("SIGN_UPS_PER_HOUR", "60"))
