"""Another exercise instead of a planned one, in one workout only

Revision ID: d7e2b5c9a4f1
Revises: f4a9c1e7b3d6
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'd7e2b5c9a4f1'
down_revision: Union[str, Sequence[str], None] = 'f4a9c1e7b3d6'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'workoutswap',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('workout_id', sa.Integer(), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.Column('exercise_id', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['workout_id'], ['workout.id']),
        sa.ForeignKeyConstraint(['exercise_id'], ['exercise.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('workout_id', 'position', name='uq_one_swap_per_place'),
    )


def downgrade() -> None:
    op.drop_table('workoutswap')
