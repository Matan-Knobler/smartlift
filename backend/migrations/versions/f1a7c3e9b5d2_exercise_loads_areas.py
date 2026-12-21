"""Body areas an exercise loads

Revision ID: f1a7c3e9b5d2
Revises: c9f4a2b7e1d5
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'f1a7c3e9b5d2'
down_revision: Union[str, Sequence[str], None] = 'c9f4a2b7e1d5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('exercise', sa.Column('loads_areas', sa.JSON(), nullable=False, server_default=sa.text("'[]'")))


def downgrade() -> None:
    with op.batch_alter_table('exercise') as batch_op:
        batch_op.drop_column('loads_areas')
