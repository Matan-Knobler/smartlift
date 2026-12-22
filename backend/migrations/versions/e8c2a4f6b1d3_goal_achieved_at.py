"""goal achieved_at

Revision ID: e8c2a4f6b1d3
Revises: d5b8f2a6c4e1
Create Date: 2026-12-21 12:40:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


# revision identifiers, used by Alembic.
revision: str = 'e8c2a4f6b1d3'
down_revision: Union[str, Sequence[str], None] = 'd5b8f2a6c4e1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('strengthgoal', sa.Column('achieved_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=True))
    # Goals that were already reached before this column existed get the time of the first set
    # that reached the target. A target is always above the best lift when it is saved,
    # so any such set came after the goal was made
    op.execute(
        "UPDATE strengthgoal SET achieved_at = ("
        "SELECT MIN(workoutset.created_at) FROM workoutset "
        "WHERE workoutset.user_id = strengthgoal.user_id "
        "AND workoutset.exercise_id = strengthgoal.exercise_id "
        "AND workoutset.weight_kg >= strengthgoal.target_kg)"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('strengthgoal', 'achieved_at')
