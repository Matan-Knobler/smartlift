"""Sharing goals with the coach

Revision ID: c9f4a2b7e1d5
Revises: 7a71deb62f2a
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = 'c9f4a2b7e1d5'
down_revision: Union[str, Sequence[str], None] = '7a71deb62f2a'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('coachlink', sa.Column('goals_shared_at', sa.DateTime(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('coachlink') as batch_op:
        batch_op.drop_column('goals_shared_at')
