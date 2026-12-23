"""When a body weight goal was reached

Revision ID: e3a8c6f2b7d5
Revises: d7e2b5c9a4f1
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

revision: str = 'e3a8c6f2b7d5'
down_revision: Union[str, Sequence[str], None] = 'd7e2b5c9a4f1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Goals that were already reached stay empty until the next weighing, which checks them
    op.add_column('weightgoal', sa.Column('achieved_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=True))


def downgrade() -> None:
    op.drop_column('weightgoal', 'achieved_at')
