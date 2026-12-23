"""How active a user is, for the calorie target

Revision ID: a9d4f7b2c6e8
Revises: e3a8c6f2b7d5
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

revision: str = 'a9d4f7b2c6e8'
down_revision: Union[str, Sequence[str], None] = 'e3a8c6f2b7d5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('profile', sa.Column('activity', sqlmodel.sql.sqltypes.AutoString(), nullable=True))


def downgrade() -> None:
    op.drop_column('profile', 'activity')
