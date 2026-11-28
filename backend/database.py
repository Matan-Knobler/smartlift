from pathlib import Path

from sqlmodel import SQLModel, create_engine

DB_PATH = Path(__file__).parent / "smartlift.db"
DATABASE_URL = f"sqlite:///{DB_PATH.as_posix()}"

engine = create_engine(DATABASE_URL)


def create_db_and_tables():
    SQLModel.metadata.create_all(engine)
