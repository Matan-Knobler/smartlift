"""Lets only as many requests run at once as the server can actually serve.

Without it, a burst takes all the threads and database connections: requests that hold a connection
wait for a thread, the threads wait for a connection, and after 30 seconds they fail with a 500.
Here the extra requests wait before they hold either one, and are served in the order they came."""

import asyncio

from fastapi import Request

from database import MAX_CONNECTIONS

# Checking a password takes much CPU and memory (see security.py), so those requests have their own
# short line. A burst of logins then can't make someone in the gym wait to save a set
PASSWORD_PATHS = {"/login", "/users", "/me/password", "/me/delete"}
PASSWORD_AT_ONCE = 2
MAIN_AT_ONCE = MAX_CONNECTIONS - PASSWORD_AT_ONCE

password_line = asyncio.Semaphore(PASSWORD_AT_ONCE)
# Every request uses at most one connection, so the two lines together never ask for more than there are
main_line = asyncio.Semaphore(MAIN_AT_ONCE)


async def take_turn(request: Request):
    """A dependency of every endpoint. It waits for a free place and gives it back when the request is done."""
    checks_password = request.method == "POST" and request.url.path in PASSWORD_PATHS
    async with password_line if checks_password else main_line:
        yield
