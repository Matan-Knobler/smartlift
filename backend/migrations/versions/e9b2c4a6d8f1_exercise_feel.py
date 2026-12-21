"""Whether an exercise of a workout hurt an injured area

Revision ID: e9b2c4a6d8f1
Revises: f1a7c3e9b5d2
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'e9b2c4a6d8f1'
down_revision: Union[str, Sequence[str], None] = 'f1a7c3e9b5d2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'exercisefeel',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('workout_id', sa.Integer(), sa.ForeignKey('workout.id'), nullable=False),
        sa.Column('exercise_id', sa.Integer(), sa.ForeignKey('exercise.id'), nullable=False),
        sa.Column('area', sa.String(), nullable=False),
        sa.Column('hurt', sa.Boolean(), nullable=False),
        sa.UniqueConstraint('workout_id', 'exercise_id', 'area', name='uq_feel_per_exercise_and_area'),
    )
    op.create_index('ix_exercisefeel_exercise_id', 'exercisefeel', ['exercise_id'])


def downgrade() -> None:
    op.drop_index('ix_exercisefeel_exercise_id', table_name='exercisefeel')
    op.drop_table('exercisefeel')
