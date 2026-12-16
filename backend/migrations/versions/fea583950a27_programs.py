"""programs

Revision ID: fea583950a27
Revises: b2d7f9a1c3e5
Create Date: 2026-12-14 21:11:03

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel


# revision identifiers, used by Alembic.
revision: str = 'fea583950a27'
down_revision: Union[str, Sequence[str], None] = 'b2d7f9a1c3e5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'program',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('trainee_id', sa.Integer(), nullable=False),
        sa.Column('coach_id', sa.Integer(), nullable=True),
        sa.Column('name', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column('created_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column('replaced_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=True),
        sa.ForeignKeyConstraint(['coach_id'], ['user.id']),
        sa.ForeignKeyConstraint(['trainee_id'], ['user.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_program_trainee_id', 'program', ['trainee_id'])
    # Two indexes, because two empty coaches are never equal in an index: a plan with no coach needs its own
    op.create_index('uq_one_current_program_per_coach', 'program', ['trainee_id', 'coach_id'], unique=True,
                    sqlite_where=sa.text('replaced_at IS NULL AND coach_id IS NOT NULL'),
                    postgresql_where=sa.text('replaced_at IS NULL AND coach_id IS NOT NULL'))
    op.create_index('uq_one_current_own_program', 'program', ['trainee_id'], unique=True,
                    sqlite_where=sa.text('replaced_at IS NULL AND coach_id IS NULL'),
                    postgresql_where=sa.text('replaced_at IS NULL AND coach_id IS NULL'))

    op.create_table(
        'programday',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('program_id', sa.Integer(), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.Column('name', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.ForeignKeyConstraint(['program_id'], ['program.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_programday_program_id', 'programday', ['program_id'])

    op.create_table(
        'programexercise',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('day_id', sa.Integer(), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.Column('exercise_id', sa.Integer(), nullable=False),
        sa.Column('sets', sa.Integer(), nullable=False),
        sa.Column('reps', sa.Integer(), nullable=False),
        sa.Column('weight_kg', sa.Float(), nullable=True),
        sa.Column('note', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
        sa.ForeignKeyConstraint(['day_id'], ['programday.id']),
        sa.ForeignKeyConstraint(['exercise_id'], ['exercise.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_programexercise_day_id', 'programexercise', ['day_id'])


def downgrade() -> None:
    """Downgrade schema."""
    # The children first, since they point to their parents
    op.drop_table('programexercise')
    op.drop_table('programday')
    op.drop_table('program')
