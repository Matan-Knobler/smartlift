"""Plain values and functions shared by the test files."""

from sqlalchemy import event
from sqlalchemy.engine import Engine

# Tests copy this and change one field, e.g. {**VALID_SET, "reps": "5"}
VALID_SET = {"exercise_id": 1, "weight_kg": 80, "reps": 5}
# One day with one exercise, the smallest plan that is allowed. Exercise 1 is in the starter library
VALID_PROGRAM = {
    "name": "Push",
    "days": [{"name": "Chest", "exercises": [{"exercise_id": 1, "sets": 3, "reps": 8}]}],
}
VALID_USER = {
    "email": "Matan@Example.com",
    "password": "mypassword1",
    "role": "trainee",
}


def log_in(client, email="matan@example.com", role="trainee"):
    """Sign up and log in. The client keeps the cookie, like a browser, so later requests are logged in."""
    client.post("/users", json={**VALID_USER, "email": email, "role": role})
    client.post("/login", json={"email": email, "password": "mypassword1"})


def count_queries(client, path: str, **params) -> int:
    """How many SQL statements one request to `path` sends to the database."""
    statements = []

    def record(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    event.listen(Engine, "before_cursor_execute", record)
    try:
        assert client.get(path, params=params).status_code == 200
    finally:
        event.remove(Engine, "before_cursor_execute", record)
    return len(statements)
