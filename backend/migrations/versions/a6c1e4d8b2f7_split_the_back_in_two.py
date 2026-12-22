"""Split the back into upper and lower

Until now there was one back area. Nobody can tell which half an old mark meant, so it becomes the lower back:
it is the more common one, and the plan leaves out more exercises for it. The trainee can change it in two taps.

Revision ID: a6c1e4d8b2f7
Revises: e9b2c4a6d8f1
"""
from typing import Sequence, Union

from alembic import op

revision: str = 'a6c1e4d8b2f7'
down_revision: Union[str, Sequence[str], None] = 'e9b2c4a6d8f1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute("UPDATE injury SET area = 'lower_back' WHERE area = 'back'")
    op.execute("UPDATE exercisefeel SET area = 'lower_back' WHERE area = 'back'")


def downgrade() -> None:
    # Someone may have marked both halves. Only one open "back" is allowed, so the upper one is closed first
    op.execute(
        "UPDATE injury SET resolved_at = CURRENT_TIMESTAMP WHERE area = 'upper_back' AND resolved_at IS NULL AND user_id IN "
        "(SELECT user_id FROM injury WHERE area = 'lower_back' AND resolved_at IS NULL)"
    )
    op.execute("UPDATE injury SET area = 'back' WHERE area IN ('upper_back', 'lower_back')")
    op.execute(
        "DELETE FROM exercisefeel WHERE area = 'upper_back' AND EXISTS (SELECT 1 FROM exercisefeel other "
        "WHERE other.workout_id = exercisefeel.workout_id AND other.exercise_id = exercisefeel.exercise_id AND other.area = 'lower_back')"
    )
    op.execute("UPDATE exercisefeel SET area = 'back' WHERE area IN ('upper_back', 'lower_back')")
