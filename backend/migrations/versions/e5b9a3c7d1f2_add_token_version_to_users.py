"""add token_version to users

Revision ID: e5b9a3c7d1f2
Revises: c4d8e2f1a9b3
Create Date: 2026-12-10 18:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e5b9a3c7d1f2'
down_revision: Union[str, Sequence[str], None] = 'c4d8e2f1a9b3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # server_default: the database fills existing users with 0, so the column can be NOT NULL
    # right away. Tokens made before this change have no version in them and are refused,
    # so everyone logs in once more
    with op.batch_alter_table('user', schema=None) as batch_op:
        batch_op.add_column(sa.Column('token_version', sa.Integer(), nullable=False, server_default='0'))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('user', schema=None) as batch_op:
        batch_op.drop_column('token_version')
