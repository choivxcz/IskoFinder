"""Plain-dict serializers shared by routers (one shape for web and mobile)."""
from .config import get_settings
from .models import Application, DiscoveryJob, Notification, Role, Scholarship, Source, StudentMatch, User
from .ph_geo import REGIONS
from .services.pipeline import confirmed_apply_url


def _d(x):
    return x.isoformat() if x else None


def match_out(m: StudentMatch | None) -> dict | None:
    if not m:
        return None
    return {"result": m.result.value, "score": m.score, "summary": m.details.get("summary"), "checks": m.details.get("checks", []),
            "matched": m.details.get("matched", []), "unmatched": m.details.get("unmatched", []),
            "missing": m.details.get("missing", []), "toVerify": m.details.get("to_verify", []), "computedAt": _d(m.computed_at)}


def _benefit_tags(s: Scholarship) -> list[str]:
    return sorted({b.kind.value for b in s.benefits})


MAX_MONTHLY = 50_000  # above any published PH student stipend (graduate DOST is under this); larger is a misread period


def card(s: Scholarship, m: StudentMatch | None = None, saved: bool = False) -> dict:
    p = s.current_period
    source = _web(s.announcement_url) or _web(confirmed_apply_url(s))
    geo = [c.value for c in s.criteria if c.kind.value in ("PROVINCE", "MUNICIPALITY")] or \
          [REGIONS.get(c.value, (c.value,))[0] for c in s.criteria if c.kind.value == "REGION"]
    # "/mo" only when the record says monthly and the figure is believable; a yearly or semester sum must never read as monthly
    monthly = next((b.amount for b in s.benefits if b.kind.value == "MONTHLY_ALLOWANCE" and b.amount
                    and b.period == "MONTHLY" and b.amount <= MAX_MONTHLY), None)
    return {
        "id": s.id, "title": s.title, "provider": s.provider.name if s.provider else None,
        "providerType": s.category.value, "description": s.description, "status": s.status.value,
        "statusReason": s.status_reason, "verification": s.verification_status.value,
        "opensOn": _d(p.opens_on) if p else None, "closesOn": _d(p.closes_on) if p else None,
        "locations": geo or (["Nationwide"] if s.scope == "NATIONAL" else ["No location limit stated"]),
        "levels": [c.value for c in s.criteria if c.kind.value == "EDUCATION_LEVEL"],
        "benefits": _benefit_tags(s), "monthlyAllowance": monthly, "slots": s.slots,
        "isFullyFunded": s.is_fully_funded, "completeness": s.completeness, "isDemo": s.is_demo, "isLead": s.is_lead,
        "sourceUrl": source,
        "discoveredAt": _d(s.created_at), "match": match_out(m), "saved": saved,
    }


def _web(url: str | None) -> str | None:
    """Drops javascript:, data: and other non-web schemes that scraped text or an edit could carry."""
    return url if url and url.strip().lower().startswith(("http://", "https://")) else None


def detail(s: Scholarship, m: StudentMatch | None = None, saved: bool = False, application: Application | None = None,
           staff: bool = False) -> dict:
    out = card(s, m, saved)
    apply_url = _web(s.application_url) if staff else _web(confirmed_apply_url(s))  # staff see the unconfirmed link to check it
    out.update({
        "scope": s.scope, "duration": s.duration, "renewalConditions": s.renewal_conditions,
        "applicationMethod": s.application_method, "applicationInstructions": s.application_instructions,
        "applicationUrl": apply_url, "applicationUrlUnconfirmed": bool(_web(s.application_url)) and not confirmed_apply_url(s),
        "announcementUrl": _web(s.announcement_url),
        "announcementPublishedAt": _d(s.announcement_published_at), "lastVerifiedAt": _d(s.last_verified_at),
        "updatedAt": _d(s.updated_at), "hasApplicationFee": s.has_application_fee, "isRenewalOnly": s.is_renewal_only,
        "conflicts": s.conflicts,
        "source": {"name": s.source.name, "kind": s.source.kind.value, "category": s.source.category.value} if s.source else None,
        "providerInfo": {"name": s.provider.name, "type": s.provider.type.value, "website": s.provider.website,
                         "isOfficial": s.provider.is_official, "description": s.provider.description} if s.provider else None,
        "eligibility": [{"id": c.id, "kind": c.kind.value, "value": c.value, "numericValue": c.numeric_value,
                         "description": c.description, "provenance": c.provenance.value, "evidence": c.evidence} for c in s.criteria],
        "benefitItems": [{"id": b.id, "kind": b.kind.value, "amount": b.amount, "description": b.description,
                          # an implausible monthly figure is shown without a period; its quote (evidence) stays for checking
                          "period": None if b.period == "MONTHLY" and (b.amount or 0) > MAX_MONTHLY else b.period,
                          "provenance": b.provenance.value, "evidence": b.evidence} for b in s.benefits],
        "requirements": [{"id": r.id, "name": r.name, "description": r.description, "provenance": r.provenance.value}
                         for r in s.requirements],
        "periods": [{"id": p.id, "academicYear": p.academic_year, "opensOn": _d(p.opens_on), "closesOn": _d(p.closes_on),
                     "isCurrent": p.is_current, "provenance": p.provenance.value, "evidence": p.evidence} for p in s.periods],
        "fieldProvenance": {k: v for k, v in (s.field_provenance or {}).items() if not k.startswith("_")},
        "application": application_out(application) if application else None,
        "otherSources": other_sources(s),
    })
    return out


def application_out(a: Application) -> dict:
    return {"id": a.id, "scholarshipId": a.scholarship_id, "status": a.status.value, "notes": a.notes,
            "submittedAt": _d(a.submitted_at), "updatedAt": _d(a.updated_at),
            "documents": [{"id": d.id, "name": d.name, "isReady": d.is_ready, "requirementId": d.requirement_id} for d in a.documents]}


def user_out(u: User) -> dict:
    return {"id": u.id, "email": u.email, "fullName": u.full_name, "role": u.role.value, "isActive": u.is_active,
            "createdAt": _d(u.created_at), "hasProfile": bool(u.profile and u.profile.education_level),
            "twoFactor": bool(u.totp_enabled),
            "confirmEmail": bool(get_settings().smtp_host) and u.role == Role.STUDENT and not u.email_verified_at}  # ask only when we can send


def source_out(s: Source) -> dict:
    return {"id": s.id, "name": s.name, "kind": s.kind.value, "url": s.url, "category": s.category.value,
            "providerId": s.provider_id, "enabled": s.enabled, "intervalMinutes": s.interval_minutes,
            "nextScanAt": _d(s.next_scan_at), "lastScanAt": _d(s.last_scan_at), "lastSuccessAt": _d(s.last_success_at),
            "consecutiveFailures": s.consecutive_failures, "totalScans": s.total_scans, "totalFailures": s.total_failures,
            "reliability": s.reliability, "lastError": s.last_error,
            "config": {k: v for k, v in (s.config or {}).items() if "token" not in k}}


def job_out(j: DiscoveryJob) -> dict:
    return {"id": j.id, "sourceId": j.source_id, "sourceName": j.source.name if j.source else None, "trigger": j.trigger,
            "status": j.status.value, "startedAt": _d(j.started_at), "finishedAt": _d(j.finished_at),
            "itemsFetched": j.items_fetched, "announcementsNew": j.announcements_new, "notScholarship": j.not_scholarship,
            "created": j.scholarships_created, "updated": j.scholarships_updated, "duplicates": j.duplicates,
            "failures": j.extraction_failures, "error": j.error, "log": j.log}


def notification_out(n: Notification) -> dict:
    return {"id": n.id, "kind": n.kind, "title": n.title, "body": n.body, "scholarshipId": n.scholarship_id,
            "readAt": _d(n.read_at), "createdAt": _d(n.created_at)}


def other_sources(s: Scholarship, limit: int = 6) -> list[dict]:
    """Every other post or page about this program (official sites first, then pages, then social posts), so a student
    can compare them when one source says too little."""
    from sqlalchemy import select
    from urllib.parse import urlsplit
    from sqlalchemy.orm import object_session
    from .models import DiscoveredAnnouncement
    from .services.dedupe import canonical_url
    from .services.pipeline import NO_FETCH, source_rank
    db = object_session(s)
    if not db:
        return []
    seen, out = {canonical_url(s.announcement_url)} if s.announcement_url else set(), []
    rows = db.execute(select(DiscoveredAnnouncement.url, DiscoveredAnnouncement.content_text, DiscoveredAnnouncement.published_at)
                      .where(DiscoveredAnnouncement.scholarship_id == s.id)).all()
    for url, text, posted in sorted(rows, key=lambda r: -source_rank(r[0], (r[1] or "").startswith("Web search summary"))):
        u = _web(url)
        if not u or canonical_url(u) in seen:
            continue
        seen.add(canonical_url(u))
        host = (urlsplit(u).hostname or "").removeprefix("www.")
        out.append({"url": u, "host": host, "social": bool(NO_FETCH.search(host)), "postedAt": _d(posted)})
    return out[:limit]
