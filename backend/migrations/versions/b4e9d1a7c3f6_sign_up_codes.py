"""Codes to open an account by email

Revision ID: b4e9d1a7c3f6
Revises: a5d9c3b7e1f4
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
import sqlmodel

revision: str = 'b4e9d1a7c3f6'
down_revision: Union[str, Sequence[str], None] = 'a5d9c3b7e1f4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'signupcode',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('email_hash', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column('request_hash', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column('code_hash', sqlmodel.sql.sqltypes.AutoString(), nullable=False),
        sa.Column('attempts', sa.Integer(), nullable=False),
        sa.Column('created_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=False),
        sa.Column('used_at', sqlmodel.sql.sqltypes.UTCDateTime(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_signupcode_email_hash', 'signupcode', ['email_hash'])
    op.create_index('ix_signupcode_request_hash', 'signupcode', ['request_hash'], unique=True)
    op.create_index('ix_signupcode_created_at', 'signupcode', ['created_at'])


def downgrade() -> None:
    op.drop_table('signupcode')
