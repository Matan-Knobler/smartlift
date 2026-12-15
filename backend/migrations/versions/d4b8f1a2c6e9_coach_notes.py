"""coach notes

Revision ID: d4b8f1a2c6e9
Revises: c7a1e9d3b5f8
Create Date: 2026-12-15 20:50:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd4b8f1a2c6e9'
down_revision: Union[str, Sequence[str], None] = 'c7a1e9d3b5f8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'coachnote',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('trainee_id', sa.Integer(), nullable=False),
        sa.Column('coach_id', sa.Integer(), nullable=False),
        sa.Column('text', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('workout_id', sa.Integer(), nullable=True),
        sa.Column('exercise_id', sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(['trainee_id'], ['user.id']),
        sa.ForeignKeyConstraint(['coach_id'], ['user.id']),
        sa.ForeignKeyConstraint(['workout_id'], ['workout.id']),
        sa.ForeignKeyConstraint(['exercise_id'], ['exercise.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_coachnote_trainee_id'), 'coachnote', ['trainee_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_coachnote_trainee_id'), table_name='coachnote')
    op.drop_table('coachnote')
