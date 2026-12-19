"""users: when the owner confirmed the email address

Revision ID: f8a6b7c9d0e1
Revises: e7f5a6b8c9d0
"""
from alembic import op
import sqlalchemy as sa

revision = "f8a6b7c9d0e1"
down_revision = "e7f5a6b8c9d0"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("email_verified_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "email_verified_at")
