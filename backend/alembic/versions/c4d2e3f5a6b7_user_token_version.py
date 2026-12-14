"""user token_version: bumping it signs the user out everywhere (logout, deactivation, role change)

Revision ID: c4d2e3f5a6b7
Revises: b3f1c2d4a5e6
"""
from alembic import op
import sqlalchemy as sa

revision = "c4d2e3f5a6b7"
down_revision = "b3f1c2d4a5e6"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("users") as b:
        b.add_column(sa.Column("token_version", sa.Integer(), nullable=False, server_default="0"))


def downgrade() -> None:
    with op.batch_alter_table("users") as b:
        b.drop_column("token_version")
