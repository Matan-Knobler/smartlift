from logging.config import fileConfig

from alembic import context
from sqlmodel import SQLModel

# Importing models registers every table on SQLModel.metadata, which autogenerate compares to the database
import models  # noqa: F401
from database import DATABASE_URL, engine

config = context.config

# Logging settings come from alembic.ini. Existing loggers stay on, so the server keeps logging
# when it runs migrations at startup
if config.config_file_name is not None:
    fileConfig(config.config_file_name, disable_existing_loggers=False)

# What the tables should look like, according to our models
target_metadata = SQLModel.metadata


def run_migrations_offline() -> None:
    """Write the migration as SQL text instead of running it, e.g. to review it first."""
    context.configure(
        url=DATABASE_URL,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        # SQLite can't change most columns in place. Batch mode copies the table instead.
        # On PostgreSQL it changes the table in place as usual
        render_as_batch=True,
    )

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run the migration on the database, with the same engine the server uses."""
    with engine.connect() as connection:
        # Batch mode rebuilds a SQLite table by copying it, dropping the old one and renaming the copy.
        # With foreign keys on, dropping a table that others point to could fail or delete rows,
        # so they are off while migrating. This is SQLite's own advice for changing tables.
        # PostgreSQL changes tables in place, so it needs none of this (and has no PRAGMA)
        if connection.dialect.name == "sqlite":
            connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
            connection.commit()
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            render_as_batch=True,
        )

        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
