"""Lets only as many requests run at once as the server can actually serve.

Without it, a burst takes all the threads and database connections: requests that hold a connection
wait for a thread, the threads wait for a connection, and after 30 seconds they fail with a 500.
Here the extra requests wait before they hold either one, and are served in the order they came.
A password request that waited too long is turned away, so no work is spent on an answer nobody reads."""

import asyncio

from fastapi import HTTPException, Request

from database import MAX_CONNECTIONS

# Checking a password takes much CPU and memory (see security.py), so those requests have their own
# short line. A burst of logins then can't make someone in the gym wait to save a set
PASSWORD_PATHS = {"/login", "/users", "/me/password", "/me/delete", "/password-reset/confirm"}
PASSWORD_AT_ONCE = 2
MAIN_AT_ONCE = MAX_CONNECTIONS - PASSWORD_AT_ONCE
# The site gives up on a request after 15 seconds (api.ts), so the server gives up first and says why
PASSWORD_WAIT_SECONDS = 10
# The word the site looks for, to know that trying again is safe: nothing was done yet
BUSY = "busy"

password_line = asyncio.Semaphore(PASSWORD_AT_ONCE)
# Every request uses at most one connection, so the two lines together never ask for more than there are
main_line = asyncio.Semaphore(MAIN_AT_ONCE)


async def take_turn(request: Request):
    """A dependency of every endpoint. It waits for a free place and gives it back when the request is done."""
    checks_password = request.method == "POST" and request.url.path in PASSWORD_PATHS
    if not checks_password:
        async with main_line:
            yield
        return
    try:
        async with asyncio.timeout(PASSWORD_WAIT_SECONDS):
            await password_line.acquire()
    except TimeoutError:
        raise HTTPException(status_code=503, detail=BUSY, headers={"Retry-After": "2"}) from None
    try:
        yield
    finally:
        password_line.release()
