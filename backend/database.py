import os
import sqlite3
from pathlib import Path

from alembic import command
from alembic.config import Config
from dotenv import load_dotenv
from sqlalchemy import Engine, event, make_url
from sqlmodel import Session, create_engine

# Read here too, not only in config.py: Alembic imports this file without config.py
load_dotenv()


# SQLite ignores foreign keys unless each connection turns them on. Registered on every engine,
# the tests' too, so a set can never point to a workout, user or exercise that doesn't exist.
# Only for SQLite: PostgreSQL always checks foreign keys and doesn't know PRAGMA
@event.listens_for(Engine, "connect")
def enable_foreign_keys(dbapi_connection, connection_record):
    if not isinstance(dbapi_connection, sqlite3.Connection):
        return
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    # WAL: readers don't wait for a writer. Ignored by the in-memory test databases, which can't use it
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.close()


def database_url(raw: str | None):
    """Where the data lives. Empty: the SQLite file next to this one, for working locally.
    In the cloud, DATABASE_URL holds a PostgreSQL address, e.g. the one Neon gives."""
    if not raw:
        # Relative to this file, so the server works from any folder
        return make_url(f"sqlite:///{(Path(__file__).parent / 'smartlift.db').as_posix()}")
    url = make_url(raw)
    # Hosts write postgresql:// (or the old postgres://). SQLAlchemy would then look for psycopg2,
    # so the driver we install, psycopg 3, is named here
    if url.drivername in ("postgres", "postgresql"):
        url = url.set(drivername="postgresql+psycopg")
    return url


DATABASE_URL = database_url(os.getenv("DATABASE_URL"))

# How many connections may be open at once: a few stay open, the rest are opened when busy.
# turns.py lets in no more requests than this, so none waits for a connection
POOL_SIZE = 5
EXTRA_CONNECTIONS = 10
MAX_CONNECTIONS = POOL_SIZE + EXTRA_CONNECTIONS

# pool_pre_ping: a free cloud database sleeps after a few idle minutes and drops open connections.
# A quick check before each use replaces a dropped connection, instead of failing the request
engine = create_engine(
    DATABASE_URL,
    pool_size=POOL_SIZE,
    max_overflow=EXTRA_CONNECTIONS,
    pool_pre_ping=DATABASE_URL.get_backend_name() == "postgresql",
)

# Largest id an address may hold. The id columns are INTEGER, which in PostgreSQL stops at 2^31 - 1,
# so a bigger number would make the database fail (a 500). It's refused first with a 422 instead.
# SQLite could go higher, but the same limit everywhere keeps both databases answering alike
MAX_ID = 2_147_483_647


# Next to this file, so migrations run the same from any folder
ALEMBIC_INI = Path(__file__).parent / "alembic.ini"


def run_migrations():
    """Bring the database up to the newest migration. Alembic is the only thing that creates or changes tables."""
    command.upgrade(Config(str(ALEMBIC_INI)), "head")


def get_session():
    """One session per request. yield keeps it open until the endpoint finishes."""
    with Session(engine) as session:
        yield session
