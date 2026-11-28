from fastapi import FastAPI, HTTPException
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


@app.delete("/sets/{set_id}", status_code=204)
def delete_set(set_id: int):
    with Session(engine) as session:
        set_to_delete = session.get(WorkoutSet, set_id)
        if set_to_delete is None:
            raise HTTPException(status_code=404, detail="Set not found")
        session.delete(set_to_delete)
        session.commit()