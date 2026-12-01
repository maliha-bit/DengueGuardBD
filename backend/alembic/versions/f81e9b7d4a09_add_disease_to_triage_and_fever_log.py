"""add disease to triage and fever log

Revision ID: f81e9b7d4a09
Revises: e3e4a268d8df
Create Date: 2026-12-01 15:09:33.107915

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f81e9b7d4a09'
down_revision: Union[str, None] = 'e3e4a268d8df'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # server_default backfills existing rows as 'dengue'; dropped afterward since the ORM's
    # own default=Disease.dengue (not a DB-level default) covers new rows going forward.
    op.add_column(
        'fever_logs',
        sa.Column(
            'disease', sa.Enum('dengue', 'chikungunya', 'malaria', name='disease', native_enum=False),
            nullable=False, server_default='dengue',
        ),
    )
    op.drop_constraint('uq_fever_log_user_date', 'fever_logs', type_='unique')
    op.create_unique_constraint('uq_fever_log_user_date_disease', 'fever_logs', ['user_id', 'date', 'disease'])
    op.add_column(
        'triage_results',
        sa.Column(
            'disease', sa.Enum('dengue', 'chikungunya', 'malaria', name='disease', native_enum=False),
            nullable=False, server_default='dengue',
        ),
    )
    op.alter_column('fever_logs', 'disease', server_default=None)
    op.alter_column('triage_results', 'disease', server_default=None)


def downgrade() -> None:
    op.drop_column('triage_results', 'disease')
    op.drop_constraint('uq_fever_log_user_date_disease', 'fever_logs', type_='unique')
    op.create_unique_constraint('uq_fever_log_user_date', 'fever_logs', ['user_id', 'date'])
    op.drop_column('fever_logs', 'disease')
