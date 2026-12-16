"""a client id on coach notes, so a retry does not save one twice

Revision ID: b6d2e8f4a1c7
Revises: a1f7c3d9e5b2
Create Date: 2026-12-16 17:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b6d2e8f4a1c7'
down_revision: Union[str, Sequence[str], None] = 'a1f7c3d9e5b2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

ONLY_WITH_ID = sa.text("client_id IS NOT NULL")


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('coachnote', sa.Column('client_id', sa.String(), nullable=True))
    op.create_index('uq_note_client_id', 'coachnote', ['coach_id', 'trainee_id', 'client_id'], unique=True,
                    sqlite_where=ONLY_WITH_ID, postgresql_where=ONLY_WITH_ID)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('uq_note_client_id', table_name='coachnote')
    op.drop_column('coachnote', 'client_id')
