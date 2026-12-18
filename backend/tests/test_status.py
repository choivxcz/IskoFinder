from datetime import date, timedelta

from app.models import ScholarshipStatus as S
from app.services.status import classify

T = date(2026, 12, 14)


def c(**kw):
    return classify(today=T, opens_on=kw.pop("opens", None), closes_on=kw.pop("closes", None), **kw)[0]


def test_open_with_dates():
    assert c(opens=T - timedelta(days=3), closes=T + timedelta(days=30)) == S.OPEN


def test_closing_soon():
    assert c(closes=T + timedelta(days=5)) == S.CLOSING_SOON


def test_upcoming():
    assert c(opens=T + timedelta(days=10), closes=T + timedelta(days=40)) == S.UPCOMING


def test_closed_after_deadline():
    assert c(closes=T - timedelta(days=1)) == S.CLOSED


def test_conflicts_are_flagged_not_guessed():
    st, why = classify(today=T, opens_on=None, closes_on=T + timedelta(days=9), conflicts=["also says Jan 18"])
    assert st == S.UNVERIFIED and "Jan 18" in why


def test_open_after_close_is_unverified():
    assert c(opens=T + timedelta(days=5), closes=T) == S.UNVERIFIED


def test_renewal():
    assert c(closes=T + timedelta(days=9), is_renewal_only=True) == S.RENEWAL


def test_page_existing_is_not_open():
    assert c() == S.UNKNOWN  # no dates, no explicit statement


def test_explicitly_accepting_without_dates_is_open():
    assert c(accepting_explicit=True) == S.OPEN


def test_stale_explicit_statement_is_not_open():
    assert c(accepting_explicit=True, published_on=T - timedelta(days=500)) == S.UNKNOWN


def test_opened_without_deadline_needs_verification():
    assert c(opens=T - timedelta(days=5)) == S.UNVERIFIED


def test_ongoing_program():
    assert c(program_ongoing=True) == S.ONGOING


def test_override_wins():
    assert c(closes=T + timedelta(days=30), override=S.SUSPENDED) == S.SUSPENDED


def test_a_running_program_whose_last_window_passed_stays_ongoing():
    from datetime import date
    from app.models import ScholarshipStatus as S
    from app.services.status import classify
    st, why = classify(today=date(2026, 12, 19), opens_on=date(2026, 11, 16), closes_on=date(2026, 12, 4), program_ongoing=True)
    assert st == S.ONGOING and "December 04, 2026" in why
    assert classify(today=date(2026, 12, 19), opens_on=None, closes_on=date(2026, 12, 4))[0] == S.CLOSED
