from pathlib import Path

from sqlmodel import Session, SQLModel, create_engine

# Relative to this file, so the server works from any folder
DB_PATH = Path(__file__).parent / "smartlift.db"
DATABASE_URL = f"sqlite:///{DB_PATH.as_posix()}"

engine = create_engine(DATABASE_URL)


def create_db_and_tables():
    SQLModel.metadata.create_all(engine)


def get_session():
    """One session per request. yield keeps it open until the endpoint finishes."""
    with Session(engine) as session:
        yield session