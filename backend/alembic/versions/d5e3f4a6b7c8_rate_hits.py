"""rate_hits: rate limits stored in the database (serverless instances share no memory)

Revision ID: d5e3f4a6b7c8
Revises: c4d2e3f5a6b7
"""
from alembic import op
import sqlalchemy as sa

revision = "d5e3f4a6b7c8"
down_revision = "c4d2e3f5a6b7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "rate_hits",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("bucket", sa.String(40), nullable=False),
        sa.Column("key", sa.String(320), nullable=False),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_rate_hits_lookup", "rate_hits", ["bucket", "key", "at"])


def downgrade() -> None:
    op.drop_index("ix_rate_hits_lookup", table_name="rate_hits")
    op.drop_table("rate_hits")
