# SmartLift

A strength training app I'm building as my semester project in the developer club at the College of Management. The idea is to log workouts, see real progress over time, and later let coaches follow and guide their trainees.

It's still early. What works right now:

- Sign-up and login as a trainee or a coach, with argon2 password hashing and a JWT in an httpOnly cookie
- An exercise library of 876 exercises from the free-exercise-db, picked by body area and equipment, with a muscle map for each one
- Workouts with a running timer. Sets belong to a workout, and the first set starts one if you forgot to
- A daily readiness mark (tired, sick, slept badly) on each workout
- Logging sets with weight and reps, with a 5 second undo when deleting
- Hebrew and English, Hebrew by default with a right-to-left layout
- A welcome page for people who aren't logged in yet
- A responsive layout: one column on a phone, two columns on a laptop
- Database changes managed with Alembic migrations, and foreign keys enforced by SQLite itself
- 86 backend tests, run by GitHub Actions on every pull request together with the frontend lint and build, plus a browser test of a whole workout

A rest timer and personal records are done. Coming next: coach and trainee linking, injuries and nutrition, and counting reps and bar speed with the phone's motion sensors (video analysis of the bar path is optional, later).

## Stack

- **Backend:** Python, FastAPI, SQLModel with SQLite, Alembic, pytest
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