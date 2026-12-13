"""merge poor_sleep into tired

Revision ID: a9c3e5b7d1f4
Revises: d6f1b3e8a2c5
Create Date: 2026-12-11 13:50:00

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = 'a9c3e5b7d1f4'
down_revision: Union[str, Sequence[str], None] = 'd6f1b3e8a2c5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # "Slept badly" and "tired" meant the same to a coach, so only "tired" is left
    op.execute("UPDATE workout SET readiness = 'tired' WHERE readiness = 'poor_sleep'")


def downgrade() -> None:
    """Downgrade schema."""
    # Nothing to undo: there is no way to know which workouts were "slept badly"
    pass
