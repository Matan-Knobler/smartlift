"""coach codes and coach links

Revision ID: d6f1b3e8a2c5
Revises: b8e4d2a6c1f3
Create Date: 2026-12-10 16:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


# revision identifiers, used by Alembic.
revision: str = 'd6f1b3e8a2c5'
down_revision: Union[str, Sequence[str], None] = 'b8e4d2a6c1f3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('user', sa.Column('coach_code', sa.String(), nullable=True))
    op.create_index('ix_user_coach_code', 'user', ['coach_code'], unique=True)
    # The times are UTCDateTime, like the model: time zone aware in PostgreSQL, plain in SQLite
    op.create_table(
        'coachlink',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('coach_id', sa.Integer(), nullable=False),
        sa.Column('trainee_id', sa.Integer(), nullable=False),
        sa.Column('created_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column('accepted_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=True),
        sa.Column('ended_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=True),
        sa.ForeignKeyConstraint(['coach_id'], ['user.id']),
        sa.ForeignKeyConstraint(['trainee_id'], ['user.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_coachlink_coach_id', 'coachlink', ['coach_id'])
    op.create_index('uq_one_open_link_per_trainee', 'coachlink', ['trainee_id'], unique=True,
                    sqlite_where=sa.text('ended_at IS NULL'), postgresql_where=sa.text('ended_at IS NULL'))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('coachlink')
    op.drop_index('ix_user_coach_code', table_name='user')
    op.drop_column('user', 'coach_code')
