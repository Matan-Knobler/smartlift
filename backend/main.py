from fastapi import FastAPI
from sqlmodel import Session, select

from database import create_db_and_tables, engine
from models import WorkoutSet
from schemas import WorkoutSetCreate

app = FastAPI()

create_db_and_tables()


@app.get("/")
def read_root():
    return {"message": "SmartLift API is running"}


@app.get("/sets")
def get_sets():
    with Session(engine) as session:
        sets = session.exec(select(WorkoutSet)).all()
        return sets


@app.post("/sets", status_code=201)
def create_set(new_set: WorkoutSetCreate):
    db_set = WorkoutSet.model_validate(new_set)
    with Session(engine) as session:
        session.add(db_set)
        session.commit()
        session.refresh(db_set)
        return db_set
