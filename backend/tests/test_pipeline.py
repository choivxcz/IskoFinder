"""Discovery pipeline: idempotency, duplicates across sources, status, verification rules, matching, notifications."""
from datetime import date, timedelta

from sqlalchemy import func, select

from app.models import (
    AnnouncementState, DiscoveredAnnouncement, EduLevel, FinancialProfile, JobStatus, Notification, Provider,
    ProviderType, Role, Scholarship, ScholarshipStatus as S, Source, SourceKind, StudentMatch, StudentProfile, User,
    Verification, VerificationStatus as V, utcnow,
)
from app.services import connectors, pipeline
from app.services.connectors import ConnectorUnavailable, FetchedItem
from app.synthetic import announcements

A = {a["key"]: a for a in announcements()}


def item(key):
    a = A[key]
    return FetchedItem(url=a["url"], title=a["title"], text=a["text"])


def source(db, **kw):
    s = Source(name=kw.pop("name", "Test source"), kind=kw.pop("kind", SourceKind.MANUAL), category=ProviderType.OTHER, **kw)
    db.add(s)
    db.flush()
    return s


def student(db, **profile):
    u = User(email="s@example.org", password_hash="x", full_name="Stu", role=Role.STUDENT)
    db.add(u)
    db.flush()
    db.add(StudentProfile(user_id=u.id, **({"province": "Laguna", "region": "IV-A", "municipality": "Santa Cruz",
                                             "education_level": EduLevel.COLLEGE, "course": "BS Computer Science",
                                             "year_level": 1, "gwa": 1.5, "citizenship": "Filipino",
                                             "consent_sensitive_at": utcnow()} | profile)))
    db.add(FinancialProfile(user_id=u.id, monthly_household_income="12000"))
    db.commit()
    return u


def test_ingest_is_idempotent(db):
    src = source(db)
    assert pipeline.ingest(db, item("complete"), src, None)[0] == "CREATED"
    assert pipeline.ingest(db, item("complete"), src, None)[0] == "SEEN"
    assert db.scalar(select(func.count()).select_from(Scholarship)) == 1


def test_duplicate_from_second_source_merges(db):
    pipeline.ingest(db, item("complete"), source(db, name="Foundation site"), None)
    outcome, s = pipeline.ingest(db, item("duplicate"), source(db, name="News site"), None)
    assert outcome == "UPDATED" and db.scalar(select(func.count()).select_from(Scholarship)) == 1
    assert db.scalar(select(DiscoveredAnnouncement.state).where(DiscoveredAnnouncement.url == A["duplicate"]["url"])) == AnnouncementState.DUPLICATE


def test_conflicting_deadline_from_another_source_flags_record(db):
    pipeline.ingest(db, item("complete"), source(db), None)
    from app.synthetic import _d
    old, new = _d(date.today() + timedelta(days=40)), _d(date.today() + timedelta(days=50))  # same cycle, 10 days apart
    text = A["duplicate"]["text"].replace(old, new)
    assert text != A["duplicate"]["text"]
    _, s = pipeline.ingest(db, FetchedItem(url=A["duplicate"]["url"], title=A["duplicate"]["title"], text=text), source(db, name="b"), None)
    assert s.conflicts and s.status == S.UNVERIFIED


def test_statuses_for_scenarios(db):
    src = source(db)
    got = {k: pipeline.ingest(db, item(k), src, None)[1] for k in ("conflict", "upcoming", "facebook")}
    assert got["conflict"].status == S.UNVERIFIED
    assert got["upcoming"].status == S.UPCOMING
    out, closed = pipeline.ingest(db, item("closed"), src, None)
    assert out == "CREATED" and closed.status == S.CLOSED  # kept and shown as Closed with its last dates
    assert pipeline.ingest(db, item("renewal"), src, None)[0] == "SKIPPED"
    assert got["facebook"].status == S.CLOSING_SOON
    assert pipeline.ingest(db, item("not_scholarship"), src, None)[0] == "NOT_SCHOLARSHIP"


def test_auto_verify_only_on_official_domain(db):
    prov = Provider(name="Lakeshore Education Foundation", type=ProviderType.FOUNDATION,
                    website="https://lakeshore-foundation.example.org", is_official=True)
    db.add(prov)
    src = source(db, provider=prov)
    _, s = pipeline.ingest(db, item("complete"), src, None)
    assert s.verification_status == V.VERIFIED and s.last_verified_at
    _, s2 = pipeline.ingest(db, item("course"), source(db, name="other"), None)
    assert s2.verification_status == V.PENDING


def test_new_cycle_adds_period(db):
    src = source(db)
    _, s = pipeline.ingest(db, item("gwa"), src, None)
    nxt = A["gwa"]["text"].replace(str(date.today().year), "2099").replace(str(date.today().year + 1), "2099")
    _, s2 = pipeline.ingest(db, FetchedItem(url=A["gwa"]["url"] + "/2099", title=None, text=nxt), src, None)
    assert s2.id == s.id and len(s2.periods) == 2 and s2.current_period.closes_on.year == 2099


def test_matching_and_notifications_on_discovery(db):
    u = student(db)
    src = source(db)
    _, s = pipeline.ingest(db, item("complete"), src, None)
    _, cebu = pipeline.ingest(db, item("conflict"), src, None)
    db.commit()
    m = db.scalar(select(StudentMatch).where(StudentMatch.user_id == u.id, StudentMatch.scholarship_id == s.id))
    assert m.result.value in ("LIKELY_QUALIFIED", "QUALIFIED")
    assert db.scalar(select(StudentMatch.result).where(StudentMatch.scholarship_id == cebu.id)).value == "NOT_QUALIFIED"
    kinds = set(db.scalars(select(Notification.kind).where(Notification.user_id == u.id)))
    assert "NEW_MATCH" in kinds


def test_run_source_success_and_failure_backoff(db, monkeypatch):
    src = source(db, kind=SourceKind.RSS, url="https://feed.example.org/rss", interval_minutes=1440)
    db.commit()
    monkeypatch.setattr(pipeline, "fetch_source", lambda s: [item("complete"), item("not_scholarship")])
    job = pipeline.run_source(db, src.id, "MANUAL")
    assert job.status == JobStatus.SUCCEEDED and job.scholarships_created == 1 and job.not_scholarship == 1

    def boom(s):
        raise TimeoutError("network down")
    monkeypatch.setattr(pipeline, "fetch_source", boom)
    job = pipeline.run_source(db, src.id)
    db.refresh(src)
    assert job.status == JobStatus.FAILED and src.consecutive_failures == 1
    assert src.next_scan_at.replace(tzinfo=None) < (utcnow() + timedelta(minutes=20)).replace(tzinfo=None)  # quick retry

    def unconfigured(s):
        raise ConnectorUnavailable("token missing")
    monkeypatch.setattr(pipeline, "fetch_source", unconfigured)
    job = pipeline.run_source(db, src.id)
    assert "token missing" in job.error


def test_daily_maintenance_closes_and_reminds(db):
    u = student(db)
    src = source(db)
    _, s = pipeline.ingest(db, item("facebook"), src, None)  # deadline in 5 days
    from app.models import SavedScholarship
    db.add(SavedScholarship(user_id=u.id, scholarship_id=s.id))
    db.commit()
    pipeline.daily_maintenance(db)
    assert db.scalar(select(Notification).where(Notification.kind == "DEADLINE"))
    pipeline.daily_maintenance(db, today=date.today() + timedelta(days=30))
    db.refresh(s)
    assert s.status == S.CLOSED


def test_closed_announcement_is_kept_as_closed_with_its_last_dates(db):
    text = ("Scholarship program for college students. Applications are open from January 5, 2020 "
            "until the deadline on February 10, 2020. Grant covers tuition.")
    out, s = pipeline.ingest(db, FetchedItem(url="https://ex.example/old", title="Old Scholarship 2020", text=text),
                             source(db), None)
    assert out == "CREATED" and s.status == S.CLOSED
    assert s.current_period.closes_on == date(2020, 2, 10)
    assert db.scalar(select(func.count()).select_from(Scholarship).where(*pipeline.visible_filter())) == 1


def test_search_lead_shown_with_unverified_status(db):
    text = ("Web search summary (unverified; not the page itself):\nThe Municipality of Pagsanjan is now accepting "
            "applications for its scholarship program for college students until December 30, 2099.")
    out, s = pipeline.ingest(db, FetchedItem(url="https://www.facebook.com/x/posts/1", title="facebook.com", text=text,
                                             lead=True), source(db), None)
    assert out == "CREATED" and s.is_lead and s.status == S.UNVERIFIED
    assert db.scalar(select(func.count()).select_from(Scholarship).where(*pipeline.visible_filter())) == 1

def test_town_searches_created_once_per_town(db):
    student(db)
    pipeline.sync_town_searches(db)
    pipeline.sync_town_searches(db)
    srcs = db.scalars(select(Source).where(Source.kind == SourceKind.WEB_SEARCH)).all()
    assert len(srcs) == 1 and srcs[0].name == "Town search: Santa Cruz, Laguna" and srcs[0].url.startswith("Iskolar ng Santa Cruz scholarship Santa Cruz Laguna Philippines")


def test_town_search_reuses_saved_results_until_they_expire(db, monkeypatch):
    monkeypatch.setattr(pipeline, "run_now_if_serverless", lambda *_: None)  # the always-on scheduler setup
    first = pipeline.request_town_search(db, "pagsanjan", "Laguna")
    assert first["state"] == "queued" and first["town"] == "Pagsanjan"
    src = pipeline.town_source(db, "Pagsanjan", "Laguna", create=False)
    # what the scheduler + a successful run leave behind: one open scholarship found by this search
    long_ago = utcnow() - timedelta(days=30)
    src.next_scan_at, src.last_scan_at, src.last_success_at = utcnow() + timedelta(days=365), long_ago, long_ago
    _, s = pipeline.ingest(db, item("complete"), src, None)
    db.commit()
    again = pipeline.request_town_search(db, "Pagsanjan", "Laguna")
    assert again["state"] == "cached" and again["found"] == 1 and src.next_scan_at > utcnow()  # no new AI search
    s.status = S.CLOSED  # deadline passed -> nothing saved is still useful -> search Google again
    db.commit()
    assert pipeline.request_town_search(db, "Pagsanjan", "Laguna")["state"] == "queued"


def test_province_search_targets_the_provincial_government_and_skips_the_town_cap(db, monkeypatch):
    monkeypatch.setattr(pipeline, "run_now_if_serverless", lambda *_: None)
    monkeypatch.setattr(pipeline.get_settings(), "town_search_limit", 0)  # towns capped out
    assert pipeline.town_source(db, "Pagsanjan", "Laguna") is None
    st = pipeline.request_town_search(db, None, "Laguna")
    src = pipeline.town_source(db, None, "Laguna", create=False)
    assert st["state"] == "queued" and st["town"] == "Laguna" and src.url.startswith("Iskolar ng Laguna scholarship Provincial Government of Laguna governor")


def test_interrupted_job_is_closed_and_requeued(db):
    from app.models import DiscoveryJob
    from app.services.scheduler import recover_interrupted_jobs

    src = source(db, next_scan_at=utcnow() + timedelta(days=365))
    db.add(DiscoveryJob(source_id=src.id, trigger="SCHEDULED", status=JobStatus.RUNNING, log=[]))
    db.commit()
    assert recover_interrupted_jobs() == 1
    db.expire_all()
    assert db.scalar(select(DiscoveryJob)).status == JobStatus.FAILED and src.next_scan_at <= utcnow()


def test_failed_announcement_is_retried(db, monkeypatch):
    from app.services.llm import LLMError

    class Broken:
        model = "x"

        def parse(self, **kw):
            raise LLMError("timeout")

    src = source(db)
    monkeypatch.setattr(pipeline, "get_llm", lambda: Broken())
    assert pipeline.ingest(db, item("complete"), src, None)[0] == "FAILED"
    monkeypatch.setattr(pipeline, "get_llm", lambda: None)
    assert pipeline.ingest(db, item("complete"), src, None)[0] == "CREATED"


def test_quota_stops_job_and_schedules_retry(db, monkeypatch):
    from app.services.llm import LLMQuotaError

    calls = []

    class Limited:
        model = "x"

        def parse(self, **kw):
            calls.append(1)
            raise LLMQuotaError("quota")

    src = source(db, kind=SourceKind.RSS, url="https://feed.example/rss", interval_minutes=TOWN_MINUTES)
    monkeypatch.setattr(pipeline, "get_llm", lambda: Limited())
    monkeypatch.setattr(pipeline, "fetch_source", lambda s: [item("complete"), item("course"), item("gwa")])
    job = pipeline.run_source(db, src.id)
    assert len(calls) == 1 and job.status == JobStatus.PARTIAL
    assert src.next_scan_at <= utcnow() + timedelta(hours=1, minutes=1)


TOWN_MINUTES = 365 * 24 * 60


def test_name_search_one_source_per_name_and_reused(db, monkeypatch):
    monkeypatch.setattr(pipeline, "run_now_if_serverless", lambda *_: None)  # the always-on scheduler setup
    first = pipeline.request_name_search(db, "  DOST ")
    assert first["state"] == "queued" and first["query"] == "dost"
    assert pipeline.request_name_search(db, "dost")["query"] == "dost"
    names = [s for s in db.scalars(select(Source)) if (s.config or {}).get(pipeline.NAME_SEARCH)]
    assert len(names) == 1 and "dost scholarship" in names[0].url


def test_serverless_search_runs_in_the_request(db, monkeypatch):
    ran = []
    monkeypatch.setattr(pipeline, "run_source", lambda _db, sid, trigger: ran.append((sid, trigger)))
    out = pipeline.request_name_search(db, "Landbank")
    src = pipeline.name_source(db, "Landbank", create=False)
    assert ran == [(src.id, "MANUAL")] and src.next_scan_at > utcnow()  # claimed, so a cron tick won't repeat it
    assert out["query"] == "landbank"


def test_cron_tick_needs_secret_and_runs_due_sources(client, db, monkeypatch):
    from app.services import scheduler
    assert client.get("/api/cron/tick").status_code == 401  # no CRON_SECRET configured -> closed
    monkeypatch.setattr(scheduler.get_settings(), "cron_secret", "s3cret-value-123")
    assert client.post("/api/cron/tick", headers={"authorization": "Bearer wrong"}).status_code == 401
    src = source(db, kind=SourceKind.RSS, url="https://example.org/feed", next_scan_at=utcnow() - timedelta(minutes=1))
    db.commit()
    ran = []
    monkeypatch.setattr(scheduler, "_run", lambda sid, trigger="SCHEDULED": ran.append(sid))
    r = client.post("/api/cron/tick", headers={"authorization": "Bearer s3cret-value-123"})
    assert r.status_code == 200 and ran == [src.id] and r.json()["ran"] == [src.id]


def test_common_searches_queued_once_and_listed(client, db):
    assert pipeline.sync_common_searches(db) == len(pipeline.COMMON_SEARCHES)
    names = [s for s in db.scalars(select(Source)) if (s.config or {}).get(pipeline.NAME_SEARCH)]
    assert len(names) == len(pipeline.COMMON_SEARCHES) and all(s.enabled and s.next_scan_at is None for s in names)
    for s in names:  # pretend each ran and found nothing still open; not due again until the retry window passes
        s.last_scan_at = s.last_success_at = utcnow()
    db.commit()
    assert pipeline.sync_common_searches(db) == 0
    assert client.get("/api/reference/popular").json()["items"][0] == "DOST SEI"


def test_search_state_running_vs_queued_vs_dead_job(db, monkeypatch):
    from app.models import DiscoveryJob, JobStatus
    monkeypatch.setattr(pipeline, "run_now_if_serverless", lambda *_: None)
    pipeline.request_name_search(db, "ched tdp")
    src = pipeline.name_source(db, "ched tdp", create=False)
    job = DiscoveryJob(source_id=src.id, status=JobStatus.RUNNING)
    db.add(job)
    db.commit()
    assert pipeline.town_state(db, src) == "searching"
    job.started_at = utcnow() - timedelta(hours=1)  # killed mid-run (serverless timeout): not "searching" forever
    db.commit()
    assert pipeline.town_state(db, src) == "queued"


def test_common_searches_get_more_results(db):
    pipeline.name_source(db, "CHED")  # an older saved search with the one-off limit
    pipeline.sync_common_searches(db)
    for name in ("CHED", "CHED Tulong Dunong"):
        assert pipeline.name_source(db, name, create=False).config["max_results"] == pipeline.COMMON_RESULTS


def test_card_never_shows_a_yearly_sum_as_monthly():
    from app.models import Benefit, BenefitKind, ProviderType, Scholarship
    from app.serializers import card
    s = Scholarship(id=1, title="x", status=S.OPEN, verification_status=V.PENDING, category=ProviderType.OTHER,
                    criteria=[], periods=[], fingerprint="x", completeness=0, is_demo=False, is_lead=False)
    for period, amount, shown in [("MONTHLY", 8000, 8000), ("YEAR", 70000, None), (None, 5000, None), ("MONTHLY", 70000, None)]:
        s.benefits = [Benefit(kind=BenefitKind.MONTHLY_ALLOWANCE, amount=amount, period=period, description="d")]
        assert card(s)["monthlyAllowance"] == shown, (period, amount)


def test_official_site_searches_are_limited_to_their_domains(db, monkeypatch):
    from app.models import Source, SourceKind
    from app.services import connectors
    assert pipeline.sync_official_searches(db) == len(pipeline.OFFICIAL_SEARCHES)
    assert pipeline.sync_official_searches(db) == 0  # idempotent
    src = next(s for s in db.scalars(select(Source).where(Source.kind == SourceKind.WEB_SEARCH)) if s.config.get("official") == "DOST-SEI")
    assert src.interval_minutes == pipeline.OFFICIAL_INTERVAL
    sent = {}
    monkeypatch.setattr(connectors.get_settings(), "tavily_api_key", "k")
    monkeypatch.setattr(connectors, "tavily_search", lambda q, n, c, domains=None: sent.update(domains=domains) or [])
    connectors.web_search(src, None)
    assert sent["domains"] == ["sei.dost.gov.ph"]


def test_empty_javascript_page_falls_back_to_search_passages(monkeypatch):
    from app.models import Source, SourceKind
    from app.services import connectors
    monkeypatch.setattr(connectors.get_settings(), "tavily_api_key", "k")
    monkeypatch.setattr(connectors, "tavily_search", lambda *a, **k: [("https://sei.example.gov.ph/a", "Call", "Apply until 30 August 2027.")])
    monkeypatch.setattr(connectors, "_page_item", lambda url, c: FetchedItem(url=url, title="Call", text="Loading..."))
    [item] = connectors.web_search(Source(kind=SourceKind.WEB_SEARCH, url="q", config={}), None)
    assert "30 August 2027" in item.text and item.lead


def test_old_deadline_skips_are_read_again_as_closed(db):
    from app.models import AnnouncementState as AS, DiscoveredAnnouncement
    text = ("Scholarship program for college students. Applications are open from January 5, 2020 "
            "until the deadline on February 10, 2020. Grant covers tuition.")
    db.add(DiscoveredAnnouncement(source=source(db), url="https://ex.example/old", title="Old Scholarship 2020",
                                  content_text=text, content_hash="h", state=AS.SKIPPED,
                                  classification_reason="Not an opening: Deadline passed on February 10, 2020"))
    db.commit()
    assert pipeline.reprocess_closed_skips(db) == 1
    s = db.scalar(select(Scholarship))
    assert s.status == S.CLOSED and s.current_period.closes_on == date(2020, 2, 10)
    assert pipeline.reprocess_closed_skips(db) == 0


def test_place_search_also_looks_for_iskolar_ng_bayan_ng_place(db, monkeypatch):
    src = pipeline.town_source(db, "santa cruz", "Laguna")
    assert src.config["extra_query"] == '"Iskolar ng Bayan ng Santa Cruz" Laguna'
    assert pipeline.town_source(db, None, "Laguna").config["extra_query"] == '"Iskolar ng Bayan ng Laguna"'
    monkeypatch.setattr(connectors, "get_settings", lambda: type("S", (), {"tavily_api_key": "k"})())
    main, extra = ("https://facebook.com/a", "A", "scholar"), ("https://facebook.com/b", "𝐈𝐒𝐊𝐎𝐋𝐀𝐑 𝐍𝐆 𝐁𝐀𝐘𝐀𝐍 𝐍𝐆 𝐒𝐀𝐍𝐓𝐀 𝐂𝐑𝐔𝐙", "open")
    monkeypatch.setattr(connectors, "tavily_search", lambda q, *a, **k: [main, extra] if q.startswith('"') else [main])
    assert [i.title for i in connectors.web_search(src, None)] == ["A", "ISKOLAR NG BAYAN NG SANTA CRUZ"]

    def out_of_credits(q, *a, **k):
        if q.startswith('"'):
            raise connectors.ConnectorUnavailable("credits")
        return [main]
    monkeypatch.setattr(connectors, "tavily_search", out_of_credits)
    assert len(connectors.web_search(src, None)) == 1


def test_provincial_program_posts_merge_and_a_real_page_replaces_the_snippet(db):
    """Posts spell the provincial government differently; one program results, and the official page outranks snippets."""
    text = ("Web search summary (unverified; not the page itself):\nThe {p} runs the Iskolar ng Laguna scholarship program "
            "for college students. The program is ongoing; apply through the requirements posted.")
    out1, s1 = pipeline.ingest(db, FetchedItem(url="https://www.facebook.com/a/posts/1", title="Iskolar ng Laguna",
                                               text=text.format(p="Province of Laguna"), lead=True), source(db), None)
    out2, s2 = pipeline.ingest(db, FetchedItem(url="https://iskolar.laguna.gov.ph/", title="Iskolar ng Laguna",
                                               text=text.format(p="Provincial Government of Laguna").split("\n", 1)[1]), source(db), None)
    assert out1 == "CREATED" and s2.id == s1.id and out2 == "UPDATED"
    assert not s1.is_lead and s1.announcement_url == "https://iskolar.laguna.gov.ph/" and s1.status != S.UNVERIFIED


def test_local_government_names_are_canonical():
    from app.ph_geo import canonical_lgu
    assert canonical_lgu("Pamahalaang Panlalawigan ng Laguna") == canonical_lgu("Governors Office - Laguna") == "Provincial Government of Laguna"
    assert canonical_lgu("Municipality of Santa Cruz, Laguna") == "Local Government of Santa Cruz, Laguna"
    assert canonical_lgu("PSA Laguna Provincial Office") is None and canonical_lgu("Laguna State Polytechnic University") is None
    assert canonical_lgu("City Government of Calamba") is None  # Calamba is in Laguna and in Misamis Occidental


def test_official_page_outranks_social_posts_as_the_records_link():
    assert pipeline.source_rank("https://iskolar.laguna.gov.ph/", False) > pipeline.source_rank("https://news.example.com/a", False) \
        > pipeline.source_rank("https://www.facebook.com/x/posts/1", True)


def _lead(text, url, title):
    return FetchedItem(url=url, title=title, lead=True, text="Web search summary (unverified; not the page itself):\n" + text)


def test_a_preview_no_other_page_confirms_is_hidden_for_review(db, monkeypatch):
    src = source(db)
    src.kind = SourceKind.WEB_SEARCH
    post = "The Iskolar ni Sol grant is now accepting applications from college students in Laguna until December 30, 2099."
    calls = []
    def fake_fetch(s):
        calls.append(s.url)
        return [_lead(post, "https://www.instagram.com/p/1", "Iskolar ni Sol")] if s.name != "check" else [
            FetchedItem(url="https://news.example.com/other", title="Unrelated", text="DOST scholarship results " * 30)]
    monkeypatch.setattr(pipeline, "fetch_source", fake_fetch)
    db.commit()
    pipeline.run_source(db, src.id)
    s = db.scalar(select(Scholarship))
    assert len(calls) == 2 and s.verification_status == V.FLAGGED
    assert db.scalar(select(func.count()).select_from(Scholarship).where(*pipeline.visible_filter())) == 0


def test_a_preview_confirmed_by_an_official_page_takes_that_page_as_its_link(db, monkeypatch):
    src = source(db)
    src.kind = SourceKind.WEB_SEARCH
    post = "The Iskolar ng Laguna scholarship program is now accepting applications for college students until December 30, 2099."
    def fake_fetch(s):
        return [_lead(post, "https://www.facebook.com/x/posts/1", "Iskolar ng Laguna")] if s.name != "check" else [
            FetchedItem(url="https://iskolar.laguna.gov.ph/", title="Iskolar ng Laguna", text=post + " Requirements: grades.")]
    monkeypatch.setattr(pipeline, "fetch_source", fake_fetch)
    db.commit()
    pipeline.run_source(db, src.id)
    s = db.scalar(select(Scholarship))
    assert s.verification_status != V.FLAGGED and not s.is_lead and s.announcement_url == "https://iskolar.laguna.gov.ph/"


def test_a_later_social_post_does_not_replace_an_official_link(db):
    text = "The Iskolar ng Laguna scholarship program is ongoing for college students of Laguna. Requirements: grades."
    _, s = pipeline.ingest(db, FetchedItem(url="https://iskolar.laguna.gov.ph/", title="Iskolar ng Laguna", text=text), source(db), None)
    pipeline.ingest(db, _lead(text + " Update for existing scholars.", "https://www.facebook.com/x/posts/9", "Iskolar ng Laguna"), source(db), None)
    assert s.announcement_url == "https://iskolar.laguna.gov.ph/" and not s.is_lead


def test_a_program_named_in_several_posts_stays_shown_and_counts_match_what_shows(db, monkeypatch):
    src = source(db)
    src.kind = SourceKind.WEB_SEARCH
    src.config = {pipeline.TOWN_SEARCH: "*|Laguna"}
    post = "The Iskolar ng Laguna scholarship program is now accepting applications for college students until December 30, 2099."
    lone = "The Iskolar ni Sol grant is now accepting applications from senior high students in Laguna until December 30, 2099."
    def fake_fetch(s):
        return [_lead(post, "https://www.facebook.com/a/posts/1", "Iskolar ng Laguna"),
                _lead(post + " Payout schedule.", "https://www.facebook.com/b/posts/2", "Iskolar ng Laguna"),
                _lead(lone, "https://www.instagram.com/p/9", "Iskolar ni Sol")] if s.name != "check" else []
    monkeypatch.setattr(pipeline, "fetch_source", fake_fetch)
    db.commit()
    pipeline.run_source(db, src.id)
    shown = db.scalars(select(Scholarship).where(*pipeline.visible_filter())).all()
    assert [s.title for s in shown] == ["Iskolar ng Laguna"]
    assert pipeline.town_found(db, db.get(Source, src.id)) == 1  # hidden ones are not counted as found


def test_deploy_shows_again_what_the_strict_rule_hid_but_keeps_staff_decisions(db):
    text = "The Iskolar ng Laguna scholarship program is ongoing for college students of Laguna. Requirements: grades."
    _, s = pipeline.ingest(db, _lead(text, "https://www.facebook.com/a/posts/1", "Iskolar ng Laguna"), source(db), None)
    pipeline.ingest(db, _lead(text + " Payouts.", "https://www.facebook.com/b/posts/2", "Iskolar ng Laguna"), source(db), None)
    s.verification_status = V.FLAGGED
    db.add(Verification(scholarship_id=s.id, action="AUTO_FLAG", notes="Known only from search previews that no real page confirms"))
    db.commit()
    assert pipeline.unhide_backed_previews(db) == 1 and s.verification_status == V.PENDING
    s.verification_status = V.FLAGGED
    db.add(Verification(scholarship_id=s.id, action="FLAG", notes="staff checked it"))
    db.commit()
    assert pipeline.unhide_backed_previews(db) == 0 and s.verification_status == V.FLAGGED


def test_a_programs_own_site_merges_with_its_local_governments_posts(db):
    src = source(db)
    src.config = {pipeline.TOWN_SEARCH: "*|Laguna"}
    db.commit()
    s1 = pipeline._provider(db, "Provincial Government of Laguna", None, src, "Iskolar ng Laguna")
    assert pipeline._provider(db, "Iskolar ng Laguna", None, src, "Iskolar ng Laguna") is s1
    assert pipeline._provider(db, None, None, src, "DOST Scholarship") is None  # an unnamed maker is not guessed


def test_an_official_front_page_outranks_its_contact_page():
    r = pipeline.source_rank
    assert r("https://iskolar.laguna.gov.ph/", False) > r("https://iskolar.laguna.gov.ph/contact-us", False) \
        > r("https://news.example.com/iskolar", False) > r("https://www.facebook.com/x/posts/1", True)


def test_a_contact_page_link_is_replaced_by_the_sites_front_page(db, monkeypatch):
    text = "The Iskolar ng Laguna scholarship program is ongoing for college students of Laguna. Requirements: grades."
    _, s = pipeline.ingest(db, FetchedItem(url="https://iskolar.laguna.gov.ph/contact-us", title="Iskolar ng Laguna", text=text + " Helpdesk hotlines."), source(db), None)
    assert s
    home = FetchedItem(url="https://iskolar.laguna.gov.ph/", title="Iskolar ng Laguna",
                       text=text + " Requirements: Registration Form, Copy of Grades. Submission November 16 to December 4, 2099.")
    seen = []
    monkeypatch.setattr(pipeline, "_page_item", lambda u, c: seen.append(u) or home)
    pipeline.read_official_home(db, s, source(db), None)
    assert seen == ["https://iskolar.laguna.gov.ph/"] and s.announcement_url == "https://iskolar.laguna.gov.ph/"
    from app.serializers import other_sources
    assert [o["url"] for o in other_sources(s)] == ["https://iskolar.laguna.gov.ph/contact-us"]
