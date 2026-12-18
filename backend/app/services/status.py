"""Scholarship status intelligence. Pure function: dates + explicit signals in, (status, reason) out.
Never infers OPEN from a page merely existing; missing or conflicting dates are flagged, not guessed."""
from datetime import date

from ..models import ScholarshipStatus as S

CLOSING_SOON_DAYS = 7
STALE_AFTER_DAYS = 365


def classify(
    *,
    today: date,
    opens_on: date | None,
    closes_on: date | None,
    is_renewal_only: bool = False,
    accepting_explicit: bool | None = None,
    program_ongoing: bool = False,
    conflicts: list[str] | None = None,
    override: S | None = None,
    published_on: date | None = None,
    lead: bool = False,
) -> tuple[S, str]:
    if override:
        return override, "Set by a verification officer"
    if lead:
        return S.UNVERIFIED, "Found only in a web search summary; open the source link to confirm the details"
    if conflicts:
        return S.UNVERIFIED, "Conflicting information needs verification: " + "; ".join(conflicts)
    if is_renewal_only:
        return S.RENEWAL, "Announcement is for existing scholars renewing their grant"
    if opens_on and closes_on and opens_on > closes_on:
        return S.UNVERIFIED, f"Opening date {opens_on} is after the deadline {closes_on}"
    if closes_on and today > closes_on and program_ongoing:  # e.g. Iskolar ng Laguna: one semester's window ended, the program goes on
        return S.ONGOING, f"Program is running; its last window closed on {closes_on:%B %d, %Y}. Watch for the next call"
    if closes_on and today > closes_on:
        return S.CLOSED, f"Deadline passed on {closes_on:%B %d, %Y}"
    if opens_on and today < opens_on:
        return S.UPCOMING, f"Applications open on {opens_on:%B %d, %Y}"
    if closes_on:
        days = (closes_on - today).days
        opened = f"opened {opens_on:%B %d, %Y}" if opens_on else "opening date not stated"
        if days <= CLOSING_SOON_DAYS:
            return S.CLOSING_SOON, f"Deadline in {days} day{'s' if days != 1 else ''} ({closes_on:%B %d, %Y}); {opened}"
        return S.OPEN, f"Accepting applications until {closes_on:%B %d, %Y}; {opened}"
    # No deadline from here on.
    stale = published_on is not None and (today - published_on).days > STALE_AFTER_DAYS
    if opens_on:
        if accepting_explicit and not stale:
            return S.OPEN, f"Opened {opens_on:%B %d, %Y}; announcement states applications are being accepted (no deadline given)"
        return S.UNVERIFIED, f"Opened {opens_on:%B %d, %Y} but no deadline is stated"
    if accepting_explicit and not stale:
        return S.OPEN, "Announcement explicitly states applications are being accepted; no dates given"
    if program_ongoing:
        return S.ONGOING, "Program is running; no current application window was announced"
    if stale:
        return S.UNKNOWN, f"Announcement is over a year old ({published_on}) and gives no dates"
    return S.UNKNOWN, "No application dates were disclosed"
