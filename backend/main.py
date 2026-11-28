from fastapi import FastAPI

from schemas import WorkoutSet
from workout_log import workout

app = FastAPI()


@app.get("/")
def read_root():
    return {"message": "SmartLift API is running"}


@app.get("/sets")
def get_sets():
    return workout


@app.post("/sets")
def create_set(new_set: WorkoutSet):
    workout.append(new_set.model_dump())
    return new_set