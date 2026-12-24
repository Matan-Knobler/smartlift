# SmartLift

A strength training app for trainees and their coaches. I started it as my semester project in the developer club at the College of Management, because I wanted one place for my workouts, a direct line to a coach, training plans and a way to keep track of injuries.

Live: https://smartlift-vt9d.onrender.com/welcome/ (free hosting, so logging in can take up to a minute while the server wakes up)

## What it does

**Working out**

- Log workouts with a running timer, sets, reps, weight and personal records, and see what you lifted last time
- A library of 876 exercises with pictures and instructions, searchable in Hebrew and English
- Follow a training plan: ready-made, your own, or one from your coach
- When a machine is taken, swap the exercise for one of the same movement. It lasts for that workout only, and sets you already did still count

**Injuries**

- Mark an area that hurts, and exercises that load it are flagged, kept out of new plans and offered a replacement until you say it healed
- The suggestions come from a cautious rule and hand-checked lists. They are not medical advice

**Food**

- Daily targets for calories, protein and carbs, worked out from weight, height, age, activity and goal. Under 18 there is only a protein target
- Log what you ate from a list of 2,992 foods with pictures, or type in a product from its package once and reuse it
- The search forgives typing mistakes and knows Hebrew plurals. When it is only guessing, it says so
- An entry shows up right away. If the connection drops it stays on the screen and is sent again, without being saved twice
- The food log is private. A coach can't see it

**With a coach**

- A trainee sends a request with the coach's code. The coach sees nothing until accepting it, and either side can end it at any time
- The coach writes plans, follows progress and leaves notes on a workout or a single exercise
- Goals and body weight stay private unless the trainee chooses to share them

It also keeps body weight and strength goals, and works in Hebrew (right to left) and English.

## Under the hood

| Part | What is used |
|---|---|
| Backend | Python, FastAPI, SQLModel, Alembic |
| Frontend | React, TypeScript, Vite |
| Database | PostgreSQL (Neon) in production, SQLite locally |
| Hosting | Render, with the frontend as a static site and the API as a web service |
| Tests | pytest for the API, Playwright for real flows in a browser |

```
backend/     one file per topic (workouts.py, programs.py, injuries.py...), models.py for the tables
  data/        exercises, foods, Hebrew names, and the lists behind the suggestions
  migrations/  every change to the database, in order
  tests/
frontend/
  src/         the screens, and locales/ for the texts in both languages
  e2e/         browser tests
render.yaml  how it is hosted
```

### Delivery

- GitHub Actions runs on every pull request: backend tests, browser tests, frontend lint and build
- The migrations are checked on PostgreSQL too, all the way down and up again, because SQLite forgives mistakes that production doesn't
- Merging to `main` deploys to Render, and the server applies new database migrations when it starts
- The Render setup is written down in [render.yaml](render.yaml), and secrets live only in environment variables

### Security

- Passwords are hashed with argon2
- The login token is a JWT in an httpOnly cookie, and logging out revokes it on every device
- Permissions are checked on the server: each role has its own routes, and someone else's data returns 404
- Wrong passwords make the next try wait longer, request size is capped and heavy actions have daily limits
- Users can delete their account and data, and a [privacy page](https://smartlift-vt9d.onrender.com/privacy/) says what is saved and who sees it

## What's next

Scanning a product's barcode, then counting reps and measuring bar speed with the phone.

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

The API docs are at http://localhost:8000/docs.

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

### Tests

```
cd backend
python -m pytest
```

For the browser tests, run `npx playwright install chromium` once and add `SIGN_UPS_PER_HOUR=1000` to `backend/.env`, because every test signs up its own users. Then, with the server and `npm run dev` running:

```
cd frontend
npm run test:e2e
```
