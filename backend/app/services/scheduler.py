"""In-process scheduler: claims due sources and runs them in worker threads; runs daily maintenance.
shortcut: single-process scheduler (set SCHEDULER_ENABLED=false on extra API replicas); move run_source/
daily_maintenance into Celery beat + workers when discovery volume needs horizontal scaling."""
import asyncio
import logging
from datetime import date, timedelta

from sqlalchemy import or_, select

from ..config import get_settings
from ..db import SessionLocal
from ..models import Source, SourceKind, utcnow
from .pipeline import daily_maintenance, run_source

log = logging.getLogger(__name__)


def claim_due_sources() -> list[int]:
    """Push next_scan_at forward before running so a slow job is never started twice."""
    with SessionLocal() as db:
        now = utcnow()
        due = db.scalars(select(Source).where(
            Source.enabled, Source.deleted_at.is_(None), Source.kind != SourceKind.MANUAL,
            or_(Source.next_scan_at.is_(None), Source.next_scan_at <= now))).all()
        for s in due:
            s.next_scan_at = now + timedelta(minutes=s.interval_minutes)
        db.commit()
        return [s.id for s in due]


def _run(source_id: int, trigger: str = "SCHEDULED") -> None:
    with SessionLocal() as db:
        run_source(db, source_id, trigger)


def _maintenance() -> None:
    with SessionLocal() as db:
        daily_maintenance(db)


async def scheduler_loop(stop: asyncio.Event) -> None:
    tick = get_settings().scheduler_tick_seconds
    last_maint: date | None = None
    while not stop.is_set():
        try:
            if last_maint != date.today():
                await asyncio.to_thread(_maintenance)
                last_maint = date.today()
            for sid in await asyncio.to_thread(claim_due_sources):
                await asyncio.to_thread(_run, sid)
        except Exception:
            log.exception("scheduler tick failed")
        try:
            await asyncio.wait_for(stop.wait(), timeout=tick)
        except TimeoutError:
            pass
