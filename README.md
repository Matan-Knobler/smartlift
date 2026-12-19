# SmartLift

A strength training app I'm building as my semester project in the developer club at the College of Management. The idea is to log workouts, see real progress over time, and later let coaches follow and guide their trainees.

It's still in progress. What works right now:

- Sign-up and login as a trainee or a coach, with argon2 password hashing, a JWT in an httpOnly cookie, a login limiter, and a refusal of common passwords at sign-up
- An exercise library of 876 exercises from the free-exercise-db, picked by body area and equipment, with a muscle map for each one
- Workouts with a running timer, a rest timer, personal records, and a "last time" for each exercise. A daily readiness mark (tired, sick) on each workout
- Logging sets with weight and reps, with a 5 second undo when deleting
- Coach and trainee linking: the coach shares a code, the trainee confirms, and can cancel at any moment. Permissions are checked on the server, not only in the screens
- Programs: a coach builds and sends a plan, or a trainee builds their own. Notes from the coach on workouts and exercises
- A profile, and weight and strength goals
- A trainee can mark a body area that hurts
- Hebrew and English, Hebrew by default with a right-to-left layout
- A welcome page for people who aren't logged in yet
- A responsive layout: one column on a phone, two columns on a laptop
- Database changes managed with Alembic migrations. SQLite locally, PostgreSQL (Neon) in the cloud
- About 400 backend tests and 13 browser test files. GitHub Actions runs the backend tests, `alembic check`, and the frontend lint and build on every pull request

Not built yet: nutrition, swapping exercises around an injury, and counting reps and bar speed with the phone's motion sensors (video analysis of the bar path is optional, later).

## Stack

- **Backend:** Python, FastAPI, SQLModel (SQLite locally, PostgreSQL in the cloud), Alembic, pytest
- **Frontend:** React with TypeScript, Vite, react-i18next

It runs in the phone browser, since the plan is to read the phone's motion sensors to measure lifts.

## Running it locally

You need Python and Node.js.

### Backend

```
cd backend
python -m venv .venv
.venv\Scripts\activate
python -m pip install -r requirements-dev.txt
```

On Mac or Linux, activate with `source .venv/bin/activate` instead.

Copy `.env.example` to `.env` and set your own `SECRET_KEY`. The example file has the command for generating one. Then:

```
fastapi dev main.py
```

The server creates the database and applies any new migrations by itself when it starts. After changing a model, create a migration with `python -m alembic revision --autogenerate -m "what changed"` and read it before running it.

The API docs are at http://localhost:8000/docs. To run the backend tests: `python -m pytest`. The browser test (with the server and `npm run dev` running, once `npx playwright install chromium` is done): `npm run test:e2e` in `frontend`

### Frontend

```
cd frontend
npm install
```

Copy `.env.example` to `.env`, then:

```
npm run dev
```

Open http://localhost:5173