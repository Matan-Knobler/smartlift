"""indexes for the queries on workouts and sets

Revision ID: b8e4d2a6c1f3
Revises: f2a6c8d0b4e7
Create Date: 2026-12-10 15:00:00

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'b8e4d2a6c1f3'
down_revision: Union[str, Sequence[str], None] = 'f2a6c8d0b4e7'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_index('ix_workoutset_user_exercise_weight_reps', 'workoutset',
                    ['user_id', 'exercise_id', 'weight_kg', 'reps'])
    op.create_index('ix_workoutset_workout_created', 'workoutset', ['workout_id', 'created_at'])
    op.create_index('ix_workout_user_started', 'workout', ['user_id', 'started_at'])


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('ix_workout_user_started', table_name='workout')
    op.drop_index('ix_workoutset_workout_created', table_name='workoutset')
    op.drop_index('ix_workoutset_user_exercise_weight_reps', table_name='workoutset')
