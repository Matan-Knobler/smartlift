"""The barcode of a user's product

Revision ID: a4d7c2f9e8b1
Revises: f3b8d1c6a9e2
Create Date: 2026-12-31

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a4d7c2f9e8b1"
down_revision: Union[str, Sequence[str], None] = "f3b8d1c6a9e2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("userfood", sa.Column("barcode", sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column("userfood", "barcode")
