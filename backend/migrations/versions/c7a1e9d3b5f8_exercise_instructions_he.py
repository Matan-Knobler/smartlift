"""exercise instructions_he

Revision ID: c7a1e9d3b5f8
Revises: fea583950a27
Create Date: 2026-12-15 20:10:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c7a1e9d3b5f8'
down_revision: Union[str, Sequence[str], None] = 'fea583950a27'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Existing rows get an empty list, which the app reads as "no Hebrew steps yet"
    op.add_column('exercise', sa.Column('instructions_he', sa.JSON(), server_default=sa.text("'[]'"), nullable=False))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('exercise') as batch:
        batch.drop_column('instructions_he')
