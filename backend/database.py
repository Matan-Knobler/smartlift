from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import Engine, event
from sqlmodel import Session, create_engine


# SQLite ignores foreign keys unless each connection turns them on. Registered on every engine,
# the tests' too, so a set can never point to a workout, user or exercise that doesn't exist
@event.listens_for(Engine, "connect")
def enable_foreign_keys(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    # WAL: readers don't wait for a writer. Ignored by the in-memory test databases, which can't use it
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.close()

# Relative to this file, so the server works from any folder
DB_PATH = Path(__file__).parent / "smartlift.db"
DATABASE_URL = f"sqlite:///{DB_PATH.as_posix()}"

engine = create_engine(DATABASE_URL)

# Largest integer SQLite can store. An id above it in an address is refused with a 422
MAX_SQLITE_ID = 9_223_372_036_854_775_807


# Next to this file, so migrations run the same from any folder
ALEMBIC_INI = Path(__file__).parent / "alembic.ini"


def run_migrations():
    """Bring the database up to the newest migration. Alembic is the only thing that creates or changes tables."""
    command.upgrade(Config(str(ALEMBIC_INI)), "head")


def get_session():
    """One session per request. yield keeps it open until the endpoint finishes."""
    with Session(engine) as session:
        yield session
