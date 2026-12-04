"""add is_record to sets

Revision ID: a7c3e91b2d40
Revises: a03f420a2cd5
Create Date: 2026-12-04 23:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
# SQLModel text columns show up in generated migrations as sqlmodel types
import sqlmodel


# revision identifiers, used by Alembic.
revision: str = 'a7c3e91b2d40'
down_revision: Union[str, Sequence[str], None] = 'a03f420a2cd5'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # server_default: the database fills existing sets with false, so the column can be NOT NULL
    # right away. Old sets were saved before records were counted, so none of them is marked
    with op.batch_alter_table('workoutset', schema=None) as batch_op:
        batch_op.add_column(sa.Column('is_record', sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table('workoutset', schema=None) as batch_op:
        batch_op.drop_column('is_record')
