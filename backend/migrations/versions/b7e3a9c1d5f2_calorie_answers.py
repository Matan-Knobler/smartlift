"""What a user answered to a suggested calorie target

Revision ID: b7e3a9c1d5f2
Revises: a4d7c2f9e8b1
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

revision: str = 'b7e3a9c1d5f2'
down_revision: Union[str, Sequence[str], None] = 'a4d7c2f9e8b1'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('profile', sa.Column('plan_since', sa.Date(), nullable=True))
    op.create_table(
        'calorieanswer',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('day', sa.Date(), nullable=False),
        sa.Column('change_kcal', sa.Integer(), nullable=False),
        sa.Column('accepted', sa.Boolean(), nullable=False),
        sa.Column('goal', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column('activity', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['user.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('user_id', 'day', name='uq_calorie_answer_per_day'),
    )


def downgrade() -> None:
    op.drop_table('calorieanswer')
    op.drop_column('profile', 'plan_since')
