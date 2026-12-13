"""one running workout per user

Revision ID: c4d8e2f1a9b3
Revises: a7c3e91b2d40
Create Date: 2026-12-10 11:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c4d8e2f1a9b3'
down_revision: Union[str, Sequence[str], None] = 'a7c3e91b2d40'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Two requests at the same moment could each start a workout. Before the index can exist,
    # every user keeps only the newest running workout, and the older ones end at their last set
    # (or at their start, if they have no sets)
    op.execute(
        """
        UPDATE workout
        SET ended_at = COALESCE(
            (SELECT MAX(created_at) FROM workoutset WHERE workoutset.workout_id = workout.id),
            started_at
        )
        WHERE ended_at IS NULL
          AND id NOT IN (SELECT MAX(id) FROM workout WHERE ended_at IS NULL GROUP BY user_id)
        """
    )
    op.create_index(
        'uq_one_running_workout_per_user',
        'workout',
        ['user_id'],
        unique=True,
        sqlite_where=sa.text('ended_at IS NULL'),
        postgresql_where=sa.text('ended_at IS NULL'),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('uq_one_running_workout_per_user', table_name='workout')
