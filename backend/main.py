from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Path, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlmodel import Session, select

from config import FRONTEND_URL
from database import create_db_and_tables, get_session
from models import User, WorkoutSet
from schemas import LoginRequest, Token, UserCreate, UserPublic, WorkoutSetCreate
from security import create_access_token, hash_password, verify_password

# Largest integer SQLite can store
MAX_SQLITE_ID = 9_223_372_036_854_775_807

@asynccontextmanager
async def lifespan(app: FastAPI):
    """Runs on startup, not on import, so importing main in tests doesn't touch the real database."""
    create_db_and_tables()
    yield

app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL],
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["Content-Type"],
)

@app.exception_handler(RequestValidationError)
def validation_error_handler(request: Request, exc: RequestValidationError):
    """Return the standard 422 errors without the input, which may not be valid JSON."""
    errors = [
        {key: value for key, value in error.items() if key != "input"}
        for error in exc.errors()
    ]
    return JSONResponse(status_code=422, content=jsonable_encoder({"detail": errors}))

@app.get("/")
def read_root():
    return {"message": "SmartLift API is running"}

@app.get("/sets")
def get_sets(session: Session = Depends(get_session)):
    return session.exec(select(WorkoutSet)).all()

@app.post("/sets", status_code=201)
def create_set(new_set: WorkoutSetCreate, session: Session = Depends(get_session)):
    db_set = WorkoutSet.model_validate(new_set)
    session.add(db_set)
    session.commit()
    # Reload from the database to get the id it assigned
    session.refresh(db_set)
    return db_set

@app.delete(
    "/sets/{set_id}",
    status_code=204,
    responses={404: {"description": "Set not found"}},
)
def delete_set(
    set_id: int = Path(ge=1, le=MAX_SQLITE_ID),
    session: Session = Depends(get_session),
):
    set_to_delete = session.get(WorkoutSet, set_id)
    if set_to_delete is None:
        raise HTTPException(status_code=404, detail="Set not found")
    session.delete(set_to_delete)
    session.commit()

# response_model filters the reply to UserPublic's fields, so the hash can never leak
@app.post(
    "/users",
    status_code=201,
    response_model=UserPublic,
    responses={409: {"description": "Email already registered"}},
)
def create_user(new_user: UserCreate, session: Session = Depends(get_session)):
    # Checked here for a clear 409. The unique column still guards against two sign-ups at once
    existing = session.exec(select(User).where(User.email == new_user.email)).first()
    if existing is not None:
        raise HTTPException(status_code=409, detail="Email already registered")
    user = User(
        email=new_user.email,
        hashed_password=hash_password(new_user.password),
        role=new_user.role,
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return user

@app.post(
    "/login",
    response_model=Token,
    responses={401: {"description": "Wrong email or password"}},
)
def login(credentials: LoginRequest, session: Session = Depends(get_session)):
    user = session.exec(select(User).where(User.email == credentials.email)).first()
    # The same answer for an unknown email and a wrong password,
    # so nobody can use this endpoint to find out who has an account
    if user is None or not verify_password(credentials.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Wrong email or password")
    return Token(access_token=create_access_token(user.id))