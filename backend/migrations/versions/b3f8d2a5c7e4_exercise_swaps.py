"""What the trainee does instead of an exercise while an injury lasts

Revision ID: b3f8d2a5c7e4
Revises: a6c1e4d8b2f7
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

revision: str = 'b3f8d2a5c7e4'
down_revision: Union[str, Sequence[str], None] = 'a6c1e4d8b2f7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'exerciseswap',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('exercise_id', sa.Integer(), nullable=False),
        sa.Column('swap_exercise_id', sa.Integer(), nullable=False),
        sa.Column('created_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['user.id']),
        sa.ForeignKeyConstraint(['exercise_id'], ['exercise.id']),
        sa.ForeignKeyConstraint(['swap_exercise_id'], ['exercise.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'exercise_id', name='uq_one_swap_per_exercise'),
    )


def downgrade() -> None:
    op.drop_table('exerciseswap')
