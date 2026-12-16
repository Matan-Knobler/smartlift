"""when a coach note was read

Revision ID: a1f7c3d9e5b2
Revises: d4b8f1a2c6e9
Create Date: 2026-12-16 16:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a1f7c3d9e5b2'
down_revision: Union[str, Sequence[str], None] = 'd4b8f1a2c6e9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('coachnote', sa.Column('read_at', sa.DateTime(), nullable=True))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('coachnote', 'read_at')
