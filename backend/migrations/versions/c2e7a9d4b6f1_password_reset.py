"""Codes to choose a new password by email

Revision ID: c2e7a9d4b6f1
Revises: b5e1c8d3f7a2
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

revision: str = 'c2e7a9d4b6f1'
down_revision: Union[str, Sequence[str], None] = 'b5e1c8d3f7a2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'passwordreset',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('request_hash', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column('code_hash', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column('attempts', sa.Integer(), nullable=False),
        sa.Column('created_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column('used_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['user.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_passwordreset_user_id', 'passwordreset', ['user_id'])
    op.create_index('ix_passwordreset_request_hash', 'passwordreset', ['request_hash'], unique=True)
    op.create_index('ix_passwordreset_created_at', 'passwordreset', ['created_at'])


def downgrade() -> None:
    op.drop_table('passwordreset')
