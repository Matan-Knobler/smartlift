# SmartLift

A strength training app I'm building as my semester project in the developer club at the College of Management. The idea is to log workouts, see real progress over time, and later let coaches follow and guide their trainees.

It's still early. What works right now:

- Logging sets (exercise, weight, reps), with a 5 second undo when deleting
- Hebrew and English, Hebrew by default with a right-to-left layout
- Sign-up and login, with argon2 password hashing and JWT tokens
- 31 backend tests

Coming next: protecting each user's data, a login screen, an exercise library, coach and trainee linking, injuries and nutrition, and measuring reps and bar speed with the phone camera.

## Stack

- **Backend:** Python, FastAPI, SQLModel with SQLite, pytest
- **Frontend:** React with TypeScript, Vite, react-i18next

It runs in the phone browser, since the plan is to use the camera for measuring lifts.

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

The API docs are at http://localhost:8000/docs. To run the tests: `python -m pytest`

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