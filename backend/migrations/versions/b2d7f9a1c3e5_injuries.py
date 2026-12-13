"""injuries

Revision ID: b2d7f9a1c3e5
Revises: a9c3e5b7d1f4
Create Date: 2026-12-11 14:50:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


# revision identifiers, used by Alembic.
revision: str = 'b2d7f9a1c3e5'
down_revision: Union[str, Sequence[str], None] = 'a9c3e5b7d1f4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # The times are UTCDateTime, like the model: time zone aware in PostgreSQL, plain in SQLite
    op.create_table(
        'injury',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('area', sa.String(), nullable=False),
        sa.Column('started_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column('resolved_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['user.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_injury_user_id', 'injury', ['user_id'])
    op.create_index('uq_one_open_injury_per_area', 'injury', ['user_id', 'area'], unique=True,
                    sqlite_where=sa.text('resolved_at IS NULL'), postgresql_where=sa.text('resolved_at IS NULL'))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('injury')
