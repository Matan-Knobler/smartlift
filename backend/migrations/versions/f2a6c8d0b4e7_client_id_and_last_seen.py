"""client_id on sets, last_seen_at on workouts

Revision ID: f2a6c8d0b4e7
Revises: e5b9a3c7d1f2
Create Date: 2026-12-10 13:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


# revision identifiers, used by Alembic.
revision: str = 'f2a6c8d0b4e7'
down_revision: Union[str, Sequence[str], None] = 'e5b9a3c7d1f2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Both columns are empty for existing rows, which is what they mean: old sets have no client_id,
    # and no one has answered "still training" yet
    with op.batch_alter_table('workoutset', schema=None) as batch_op:
        batch_op.add_column(sa.Column('client_id', sqlmodel.sql.sqltypes.AutoString(), nullable=True))
    with op.batch_alter_table('workout', schema=None) as batch_op:
        # UTCDateTime, like the model: a time zone aware column in PostgreSQL, a plain one in SQLite
        batch_op.add_column(sa.Column('last_seen_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=True))
    op.create_index(
        'uq_set_client_id_per_user',
        'workoutset',
        ['user_id', 'client_id'],
        unique=True,
        sqlite_where=sa.text('client_id IS NOT NULL'),
        postgresql_where=sa.text('client_id IS NOT NULL'),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('uq_set_client_id_per_user', table_name='workoutset')
    with op.batch_alter_table('workout', schema=None) as batch_op:
        batch_op.drop_column('last_seen_at')
    with op.batch_alter_table('workoutset', schema=None) as batch_op:
        batch_op.drop_column('client_id')
