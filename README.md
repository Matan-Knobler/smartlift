# SmartLift

A strength training app for trainees and their coaches. I started it as my semester project in the developer club at the College of Management, because I wanted one place for my workouts, a direct line to a coach, training plans and a way to keep track of injuries.

Live: https://smartlift-vt9d.onrender.com/welcome/ (free hosting, so logging in can take up to a minute while the server wakes up)

## What it does

- Log workouts with a running timer, sets, reps, weight and personal records
- A library of 876 exercises, searchable by body area and equipment
- A coach and a trainee link by invite code. The coach sees nothing until the link is accepted, and either side can end it
- Training plans, from a coach or built by yourself, with progress against the plan
- Coach notes on a workout or a single exercise
- Mark an injured area so your coach sees it (this is not medical advice)
- Body weight and strength goals
- Hebrew and English, with a right-to-left layout

## Under the hood

| Part | What is used |
|---|---|
| Backend | Python, FastAPI, SQLModel, Alembic |
| Frontend | React, TypeScript, Vite |
| Database | PostgreSQL (Neon) in production, SQLite locally |
| Hosting | Render, with the frontend as a static site and the API as a web service |
| Tests | pytest for the API, Playwright for browser flows |

### Delivery

- GitHub Actions runs on every pull request: backend tests, browser tests, a check that the migrations match the models, frontend lint and build
- Merging to `main` deploys to Render, and the server applies new database migrations when it starts
- The Render setup is written down in [render.yaml](render.yaml), and secrets live only in environment variables

### Security

- Passwords are hashed with argon2
- The login token is a JWT in an httpOnly cookie, and logging out revokes it on every device
- Permissions are checked on the server: each role has its own routes, and someone else's data returns 404
- Failed logins are rate limited, request size is capped and heavy actions have daily limits
- Users can delete their account and data

## What's next

Filtering plans around injuries, swapping exercises, nutrition targets, and measuring reps and bar speed by filming the bar with the phone's camera.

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
