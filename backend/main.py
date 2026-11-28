from fastapi import FastAPI, HTTPException, Path, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlmodel import Session, select

from database import create_db_and_tables, engine
from models import WorkoutSet
from schemas import WorkoutSetCreate

MAX_SQLITE_ID = 9_223_372_036_854_775_807

app = FastAPI()

create_db_and_tables()


@app.exception_handler(RequestValidationError)
def validation_error_handler(request: Request, exc: RequestValidationError):
    errors = [
        {key: value for key, value in error.items() if key != "input"}
        for error in exc.errors()
    ]
    return JSONResponse(status_code=422, content=jsonable_encoder({"detail": errors}))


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
def delete_set(set_id: int = Path(ge=1, le=MAX_SQLITE_ID)):
    with Session(engine) as session:
        set_to_delete = session.get(WorkoutSet, set_id)
        if set_to_delete is None:
            raise HTTPException(status_code=404, detail="Set not found")
        session.delete(set_to_delete)
        session.commit()