"""A rep range in a program: 6-10 instead of one number

Revision ID: f3b8d1c6a9e2
Revises: e9c4b7a1d5f2
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'f3b8d1c6a9e2'
down_revision: Union[str, Sequence[str], None] = 'e9c4b7a1d5f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Empty for every existing row, which means what it meant before: exactly that many reps
    op.add_column('programexercise', sa.Column('reps_max', sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column('programexercise', 'reps_max')
