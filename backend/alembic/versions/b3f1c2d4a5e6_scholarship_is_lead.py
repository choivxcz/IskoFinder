"""scholarship is_lead flag (records built from search-result summaries)

Revision ID: b3f1c2d4a5e6
Revises: e626d9ddde40
"""
from alembic import op
import sqlalchemy as sa

revision = "b3f1c2d4a5e6"
down_revision = "e626d9ddde40"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("scholarship_opportunities") as b:
        b.add_column(sa.Column("is_lead", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade() -> None:
    with op.batch_alter_table("scholarship_opportunities") as b:
        b.drop_column("is_lead")
