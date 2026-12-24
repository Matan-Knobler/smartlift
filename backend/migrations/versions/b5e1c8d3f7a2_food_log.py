"""What a user ate, and the products they typed in

Revision ID: b5e1c8d3f7a2
Revises: a9d4f7b2c6e8
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

revision: str = 'b5e1c8d3f7a2'
down_revision: Union[str, Sequence[str], None] = 'a9d4f7b2c6e8'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def values() -> list[sa.Column]:
    """What is in 100 grams, the same in both tables."""
    needed = ['kcal', 'protein_g', 'carbs_g', 'fat_g']
    optional = ['saturated_fat_g', 'sugars_g', 'fiber_g', 'sodium_mg']
    return [sa.Column(name, sa.Float(), nullable=name in optional) for name in needed + optional]


def upgrade() -> None:
    op.create_table(
        'userfood',
        *values(),
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('name', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column('unit_grams', sa.Float(), nullable=True),
        sa.Column('created_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column('client_id', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['user.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_userfood_user_id', 'userfood', ['user_id'])
    op.create_index(
        'uq_user_food_client_id', 'userfood', ['user_id', 'client_id'], unique=True,
        sqlite_where=sa.text('client_id IS NOT NULL'), postgresql_where=sa.text('client_id IS NOT NULL'),
    )
    op.create_table(
        'foodentry',
        *values(),
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('day', sa.Date(), nullable=False),
        sa.Column('food_key', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
        sa.Column('user_food_id', sa.Integer(), nullable=True),
        sa.Column('name', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column('amount', sa.Float(), nullable=False),
        sa.Column('unit', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column('unit_grams', sa.Float(), nullable=False),
        sa.Column('created_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column('client_id', sqlmodel.sql.sqltypes.AutoString(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['user.id']),
        sa.ForeignKeyConstraint(['user_food_id'], ['userfood.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_foodentry_user_food_id', 'foodentry', ['user_food_id'])
    op.create_index('ix_foodentry_user_day', 'foodentry', ['user_id', 'day'])
    op.create_index(
        'uq_food_entry_client_id', 'foodentry', ['user_id', 'client_id'], unique=True,
        sqlite_where=sa.text('client_id IS NOT NULL'), postgresql_where=sa.text('client_id IS NOT NULL'),
    )


def downgrade() -> None:
    op.drop_table('foodentry')
    op.drop_table('userfood')
