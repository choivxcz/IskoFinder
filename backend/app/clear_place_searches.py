"""Delete every saved town and province search and the scholarships it found, so the next student who picks that
place triggers a fresh web search. Uses DATABASE_URL like the API does. Dry run unless --yes is given.

    python -m app.clear_place_searches          # shows what would go
    python -m app.clear_place_searches --yes    # deletes it
"""
import sys

from sqlalchemy import delete, func, select, update

from .db import SessionLocal, engine
from .models import DiscoveredAnnouncement, DiscoveryJob, Scholarship, Source, SourceKind
from .services.pipeline import TOWN_SEARCH


def main(apply: bool) -> None:
    db = SessionLocal()
    srcs = [s for s in db.scalars(select(Source).where(Source.kind == SourceKind.WEB_SEARCH)) if (s.config or {}).get(TOWN_SEARCH)]
    ids = [s.id for s in srcs]
    sch = list(db.scalars(select(Scholarship.id).where(Scholarship.source_id.in_(ids))))
    anns = db.scalar(select(func.count()).select_from(DiscoveredAnnouncement).where(DiscoveredAnnouncement.source_id.in_(ids)))
    print(f"Database: {engine.url.render_as_string(hide_password=True).split('@')[-1]}")
    for s in srcs:
        print(" -", s.name)
    print(f"{len(srcs)} place searches, {len(sch)} scholarships, {anns} saved pages")
    if not apply:
        print("Dry run: nothing deleted. Add --yes to delete.")
        return
    db.execute(update(Scholarship).where(Scholarship.duplicate_of_id.in_(sch)).values(duplicate_of_id=None))
    db.execute(delete(DiscoveredAnnouncement).where(DiscoveredAnnouncement.source_id.in_(ids)))
    db.execute(delete(Scholarship).where(Scholarship.id.in_(sch)))  # periods, criteria, matches, tracking cascade
    db.execute(delete(DiscoveryJob).where(DiscoveryJob.source_id.in_(ids)))
    db.execute(delete(Source).where(Source.id.in_(ids)))
    db.commit()
    print("Deleted.")


if __name__ == "__main__":
    main("--yes" in sys.argv[1:])
