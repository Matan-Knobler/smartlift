# SmartLift

A strength training app for trainees and their coaches. I started it as my semester project in the developer club at the College of Management, because I wanted one place for my workouts, a direct line to a coach, training plans and a way to keep track of injuries.

Live: https://smartlift-vt9d.onrender.com/welcome/ (free hosting, so logging in can take up to a minute while the server wakes up)

You can try it without an account: the button on the first page opens a demo with made-up data, for a trainee and a coach.

## What it does

**Working out**

- Log workouts with a running timer, sets, reps, weight and personal records, and see what you lifted last time. A set shows up at once, even when the server is slow
- Warm-up sets are marked with one tap and don't count towards records or totals
- When all the reps went well, the app suggests one more rep or more weight. It stays quiet on a tired day and around an injury
- After a workout it asks where you had strength left, only when the answer changes the next suggestion
- Before the last planned set it may offer to go for a rep record, with the same weight
- A progress graph for every exercise, that you can pinch and drag, and a short summary of the week
- Check a set from a video: it counts the reps and shows how each one went. The video stays on the phone
- A rest timer that can end with a sound, a vibration or both
- A library of 876 exercises with pictures and instructions, searchable in Hebrew and English. The last ones you did come first
- Follow a training plan: ready-made, your own, or one from your coach
- When a machine is taken, swap the exercise for one of the same movement. It lasts for that workout only, and sets you already did still count
- Look back at any past day, and correct or delete a set. Records are worked out again

**Injuries**

- Mark an area that hurts, and exercises that load it are flagged, kept out of new plans and offered a replacement until you say it healed
- The suggestions come from a cautious rule and hand-checked lists. They are not medical advice

**Food**

- Daily targets for calories, protein and carbs, worked out from weight, height, age, activity and goal. Under 18 there is only a protein target
- After a few weeks, compares the weight change with the food log and suggests a new calorie target, within fixed limits. Nothing changes without a yes
- Log what you ate from a list of foods with pictures, scan a barcode, or type in a product from its package once and reuse it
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
backend/     the app, models.py for the tables, the database connection and login
  routers/     the API, one file per topic (workouts.py, programs.py, injuries.py...)
  data/        exercises, foods, Hebrew names, and the lists behind the suggestions
  migrations/  every change to the database, in order
  tests/
frontend/
  src/         a folder per topic (workout/, food/, coach/...), shared/ for what they all use,
               and locales/ for the texts in both languages
  e2e/         browser tests
mailer/      a small Google script that sends the "forgot password" email
render.yaml  how it is hosted
```

### Delivery

- GitHub Actions runs on every pull request: backend tests, browser tests, frontend lint and build
- The migrations are checked on PostgreSQL too, all the way down and up again, because SQLite forgives mistakes that production doesn't
- Merging to `main` deploys to Render, and the server applies new database migrations when it starts
- The Render setup is written down in [render.yaml](render.yaml), and secrets live only in environment variables

### Security

- Passwords are hashed with argon2
- The login token is a JWT in an httpOnly cookie. It lasts 30 days, and logging out or choosing a new password revokes it on every device
- A stranger can't use up the owner's password reset emails: a browser that logged in before is recognized by a signed cookie and has a higher limit
- Every try to sign up counts towards the hourly limit, so a script can't check a long list of emails for who has an account
- Someone who forgot their password gets an emailed code. The database keeps only its hash, and it stops working after 30 minutes or 5 wrong tries
- Permissions are checked on the server: each role has its own routes, and someone else's data returns 404
- Wrong passwords make the next try wait longer, request size is capped and heavy actions have daily limits
- Users can delete their account and data, and a [privacy page](https://smartlift-vt9d.onrender.com/privacy/) says what is saved and who sees it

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

Copy `.env.example` to `.env` and set your own `SECRET_KEY`. The example file has the command for generating one. `MAIL_URL` and `MAIL_SECRET` can stay empty: only "forgot password" needs them, and [mailer/README.md](mailer/README.md) says how to set it up. Then:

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

For the browser tests, run `npx playwright install chromium` once and add these lines to `backend/.env`. Every test signs up its own users, and one test plays the script that sends emails:

```
SIGN_UPS_PER_HOUR=1000
MAIL_URL=http://localhost:8025
MAIL_SECRET=ci-test-secret
```

Then, with the server and `npm run dev` running:

```
cd frontend
npm run test:e2e
```
