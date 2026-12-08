"""a cancelled or missed appointment frees its slot (partial unique index)

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-07 18:50:00
"""
from alembic import op
import sqlalchemy as sa


revision = '0003'
down_revision = '0002'
branch_labels = None
depends_on = None

ACTIVE = sa.text("status IN ('requested', 'confirmed', 'completed')")


def upgrade() -> None:
    with op.batch_alter_table('appointments', schema=None) as batch_op:
        batch_op.drop_constraint('uq_doctor_slot', type_='unique')
    op.create_index('uq_doctor_slot_active', 'appointments', ['doctor_id', 'start_at'], unique=True,
                    sqlite_where=ACTIVE, postgresql_where=ACTIVE)


def downgrade() -> None:
    op.drop_index('uq_doctor_slot_active', table_name='appointments')
    with op.batch_alter_table('appointments', schema=None) as batch_op:
        batch_op.create_unique_constraint('uq_doctor_slot', ['doctor_id', 'start_at'])
