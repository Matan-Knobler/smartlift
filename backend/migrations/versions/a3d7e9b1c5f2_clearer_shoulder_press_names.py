"""Hebrew names that say how the picture shows the exercise

The picture of the two-arm dumbbell press shows a person sitting, and the picture of the one-arm press shows
a person standing. The old names said neither, so a user looking for a seated or a standing press couldn't tell.
New databases get the names from the library file. This changes the rows of a database that already has them.

Revision ID: a3d7e9b1c5f2
Revises: c9f4a2b7e1d5
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'a3d7e9b1c5f2'
down_revision: Union[str, Sequence[str], None] = 'c9f4a2b7e1d5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# English name (the key the library uses): (old Hebrew name, new Hebrew name)
RENAMES = {
    'Dumbbell Shoulder Press': ('לחיצת כתפיים עם דאמבלים', 'לחיצת כתפיים עם דאמבלים בישיבה'),
    'Dumbbell One-Arm Shoulder Press': ('לחיצת כתף ביד אחת עם דאמבל', 'לחיצת כתף ביד אחת עם דאמבל בעמידה'),
}


def _rename(old_index: int, new_index: int) -> None:
    exercise = sa.table('exercise', sa.column('name', sa.String), sa.column('name_he', sa.String))
    for name, names in RENAMES.items():
        # Only a row that still has the old name: a name set by hand is left alone
        op.execute(
            exercise.update()
            .where(exercise.c.name == name, exercise.c.name_he == names[old_index])
            .values(name_he=names[new_index])
        )


def upgrade() -> None:
    _rename(0, 1)


def downgrade() -> None:
    _rename(1, 0)
