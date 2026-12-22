"""Three times that were saved without a time zone on PostgreSQL

The models say every time is in UTC, but these columns were created as a plain timestamp. SQLite has only one kind
of time, so nothing looked different there. The values are already UTC, so they keep the same moment.

Revision ID: f4a9c1e7b3d6
Revises: e8c2a4f6b1d3
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

revision: str = 'f4a9c1e7b3d6'
down_revision: Union[str, Sequence[str], None] = 'e8c2a4f6b1d3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

COLUMNS = [('coachlink', 'goals_shared_at'), ('coachnote', 'created_at'), ('coachnote', 'read_at')]


def _change(new_type) -> None:
    if op.get_bind().dialect.name != 'postgresql':
        return
    for table, column in COLUMNS:
        op.alter_column(table, column, type_=new_type, postgresql_using=f"{column} AT TIME ZONE 'UTC'")


def upgrade() -> None:
    _change(sqlmodel.sql.sqltypes.UTCDateTime())


def downgrade() -> None:
    _change(sa.DateTime())
