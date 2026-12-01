import os

from dotenv import load_dotenv

# Every setting is read here, so backend/.env is always loaded before anyone asks for a value
load_dotenv()

# Not a secret, so a default is fine: tests and a fresh checkout work without a .env
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")

# No default on purpose: without a real key the server must refuse to start
SECRET_KEY = os.environ["SECRET_KEY"]