"""A workout follows a day of a plan, a set can be a warm-up, and when each user signed up

Revision ID: c5d9e3f7a1b4
Revises: b3f8d2a5c7e4
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

revision: str = 'c5d9e3f7a1b4'
down_revision: Union[str, Sequence[str], None] = 'b3f8d2a5c7e4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Batch: SQLite can only add a foreign key by building the table again
    with op.batch_alter_table('workout') as batch_op:
        batch_op.add_column(sa.Column('program_day_id', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('marked_done', sa.JSON(), nullable=False, server_default=sa.text("'[]'")))
        batch_op.create_foreign_key('fk_workout_program_day', 'programday', ['program_day_id'], ['id'])
        batch_op.create_index('ix_workout_program_day_id', ['program_day_id'])
    op.add_column('workoutset', sa.Column('warmup', sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column('user', sa.Column('created_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=True))
    op.create_index('ix_user_created_at', 'user', ['created_at'])


def downgrade() -> None:
    op.drop_index('ix_user_created_at', 'user')
    with op.batch_alter_table('user') as batch_op:
        batch_op.drop_column('created_at')
    with op.batch_alter_table('workoutset') as batch_op:
        batch_op.drop_column('warmup')
    with op.batch_alter_table('workout') as batch_op:
        batch_op.drop_index('ix_workout_program_day_id')
        batch_op.drop_constraint('fk_workout_program_day', type_='foreignkey')
        batch_op.drop_column('marked_done')
        batch_op.drop_column('program_day_id')
