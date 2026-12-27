"""Which exercises still had strength left, as answered when a workout ended

Revision ID: d6a3f9e2c7b4
Revises: c2e7a9d4b6f1
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'd6a3f9e2c7b4'
down_revision: Union[str, Sequence[str], None] = 'c2e7a9d4b6f1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('workout', sa.Column('strength_left', sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column('workout', 'strength_left')
