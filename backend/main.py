from fastapi import FastAPI
from workout_log import workout

app = FastAPI()


@app.get("/")
def read_root():
    return {"message": "SmartLift API is running"}


@app.get("/sets")
def get_sets():
    return workout