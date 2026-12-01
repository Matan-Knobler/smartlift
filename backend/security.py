from pwdlib import PasswordHash

# Argon2id with the settings the library currently recommends
password_hash = PasswordHash.recommended()

def hash_password(password: str) -> str:
    """Turn a password into a one-way hash with a random salt, safe to store."""
    return password_hash.hash(password)