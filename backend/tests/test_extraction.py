"""Heuristic extraction on synthetic announcements + grounding rules that block invented data."""
from datetime import date, timedelta

import pytest

from app.services.extraction import EMPTY, Evidence, Extracted, extract_heuristic, ground
from app.synthetic import announcements

T = date.today()
A = {a["key"]: a for a in announcements(T)}


def ex(key, **kw):
    a = A[key]
    return extract_heuristic(title=a["title"], text=a["text"], url=a["url"], published_on=None, source_name="test", **kw)


def test_complete_announcement():
    e = ex("complete")
    assert e.is_scholarship and e.title == "Lakeshore Academic Excellence Scholarship"
    assert e.provider_name == "Lakeshore Education Foundation"
    assert e.provinces == ["Laguna"] and e.max_gwa == 1.75 and e.max_monthly_income_php == 25000
    assert e.opens_on == (T - timedelta(days=10)).isoformat() and e.closes_on == (T + timedelta(days=40)).isoformat()
    assert set(e.courses) == {"Computer Science", "Information Technology", "Civil Engineering"}
    assert e.year_levels == [1] and e.citizenship == "Filipino" and e.slots == 50 and e.has_application_fee is False
    kinds = {b.kind: b for b in e.benefits}
    assert kinds["MONTHLY_ALLOWANCE"].amount_php == 5000 and kinds["BOOK_ALLOWANCE"].amount_php == 3000
    assert kinds["TUITION"].amount_php is None  # "free tuition" states no peso amount: none invented
    assert len(e.required_documents) == 5 and e.application_url == "https://lakeshore-foundation.example.org/apply"


def test_missing_deadline_is_not_invented():
    e = ex("no_deadline")
    assert e.closes_on is None and e.opens_on is None and e.accepting_now_explicit


def test_conflicting_deadlines_are_kept():
    e = ex("conflict")
    assert e.closes_on and e.other_deadlines_mentioned == [(T + timedelta(days=35)).isoformat()]


def test_facebook_post():
    e = ex("facebook")
    assert e.is_scholarship and e.title == "Bulacan Iskolar ng Bayan Program"
    assert e.provinces == ["Bulacan"] and e.max_gwa == 2.25 and e.year_levels == [1, 2, 3, 4]
    assert e.application_url == "https://bulacan-scholars.example.org/apply"


def test_location_specific():
    e = ex("municipal")
    assert e.municipalities == ["Santa Cruz"] and e.provinces == ["Laguna"]
    assert e.opens_on == (T + timedelta(days=25)).isoformat() and e.closes_on == (T + timedelta(days=60)).isoformat()


def test_course_restricted():
    assert set(ex("course").courses) == {"Agriculture", "Agricultural Engineering", "Fisheries"}


def test_special_financial_conditions_and_annual_income_conversion():
    e = ex("special")
    assert e.special_categories == ["4PS"]
    assert e.max_monthly_income_php == 10000 and "max_monthly_income_php" in e.interpreted_fields


def test_not_a_scholarship():
    assert not ex("not_scholarship").is_scholarship


def test_renewal_only():
    assert ex("renewal").is_renewal_only


@pytest.mark.parametrize("key", [k for k in A if k != "not_scholarship"])
def test_every_value_with_evidence_is_grounded(key):
    a = A[key]
    e = ex(key)
    _, prov = ground(e, f"{a['title'] or ''}\n{a['text']}", a["url"])
    for field, info in prov.items():
        if info["provenance"] == "EXPLICIT":
            assert info["evidence"], field


def test_ground_rejects_fabricated_llm_output():
    text = "The Sample Grant is open to residents of Laguna. Deadline: March 3, 2027. Apply at https://ok.example.org/apply"
    fake = Extracted(**{**EMPTY, "is_scholarship": True, "classification_reason": "x", "title": "Sample Grant",
                        "provinces": ["Laguna"], "max_gwa": 9.0, "closes_on": "2027-03-03",
                        "application_url": "https://evil.example.com/phish",
                        "evidence": [Evidence(field="provinces", quote="open to residents of Laguna"),
                                     Evidence(field="closes_on", quote="Deadline: April 1, 2027")],
                        "interpreted_fields": []})
    out, prov = ground(fake, text, "https://ok.example.org/page")
    assert out.application_url is None  # URL not present in the announcement
    assert out.max_gwa is None  # impossible GWA dropped
    assert prov["provinces"]["provenance"] == "EXPLICIT"
    assert prov["closes_on"]["provenance"] == "AI_INTERPRETED"  # quote not found in text
