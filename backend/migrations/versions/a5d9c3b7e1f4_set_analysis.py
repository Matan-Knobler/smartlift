"""What a video of a set showed: fault codes per rep

Revision ID: a5d9c3b7e1f4
Revises: f3b8d1c6a9e2
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'a5d9c3b7e1f4'
down_revision: Union[str, Sequence[str], None] = 'f3b8d1c6a9e2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'setanalysis',
        sa.Column('set_id', sa.Integer(), sa.ForeignKey('workoutset.id'), primary_key=True, autoincrement=False),
        sa.Column('reps', sa.JSON(), nullable=False),
        sa.Column('checked', sa.Boolean(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table('setanalysis')
