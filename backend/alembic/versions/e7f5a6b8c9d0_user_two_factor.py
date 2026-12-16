"""users: two-step sign-in (TOTP secret, backup-code hashes)

Revision ID: e7f5a6b8c9d0
Revises: d5e3f4a6b7c8
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "e7f5a6b8c9d0"
down_revision = "d5e3f4a6b7c8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("totp_secret", sa.Text(), nullable=True))
    op.add_column("users", sa.Column("totp_enabled", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("users", sa.Column("totp_last_step", sa.Integer(), nullable=True))
    op.add_column("users", sa.Column("backup_codes", sa.JSON().with_variant(JSONB(), "postgresql"), nullable=True))


def downgrade() -> None:
    for c in ("backup_codes", "totp_last_step", "totp_enabled", "totp_secret"):
        op.drop_column("users", c)
