"""Sets where the trainee went for as many reps as possible

Revision ID: e9c4b7a1d5f2
Revises: d6a3f9e2c7b4
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'e9c4b7a1d5f2'
down_revision: Union[str, Sequence[str], None] = 'd6a3f9e2c7b4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('workoutset', sa.Column('record_try', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    op.drop_column('workoutset', 'record_try')
