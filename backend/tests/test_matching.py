from datetime import date
from types import SimpleNamespace as NS

from app.models import CriterionKind as K, MatchResult as R, Provenance as P
from app.services.matching import StudentFacts, course_matches, evaluate


def crit(kind, value=None, num=None, prov=P.EXPLICIT, desc="x"):
    return NS(kind=kind, value=value, numeric_value=num, provenance=prov, description=desc)


STUDENT = StudentFacts(region="IV-A", province="Laguna", municipality="Santa Cruz", education_level="COLLEGE",
                       course="BS Computer Science", year_level=1, gwa=1.50, citizenship="Filipino", monthly_income=12000,
                       birth_date=date(2007, 5, 1))


def outcomes(o):
    return {c.label: c.outcome for c in o.checks}


def test_prompt_example_likely_qualified_with_interpreted_income():
    cs = [crit(K.PROVINCE, "Laguna"), crit(K.EDUCATION_LEVEL, "COLLEGE"), crit(K.COURSE, "Computer Science"),
          crit(K.MAX_GWA, num=1.75), crit(K.MAX_INCOME, num=15000, prov=P.AI_INTERPRETED)]
    o = evaluate(STUDENT, cs, scholarship_verified=True)
    assert o.result == R.LIKELY_QUALIFIED
    assert outcomes(o)["Location"] == "MATCH" and outcomes(o)["Academic grade (GWA)"] == "MATCH"
    assert "interpreted" in next(c for c in o.checks if c.label == "Household income").explanation


def test_all_explicit_matches_on_verified_listing_is_qualified():
    o = evaluate(STUDENT, [crit(K.PROVINCE, "Laguna"), crit(K.MAX_GWA, num=2.0)], scholarship_verified=True)
    assert o.result == R.QUALIFIED and o.score == 100


def test_unverified_listing_caps_at_likely():
    assert evaluate(STUDENT, [crit(K.PROVINCE, "Laguna")], scholarship_verified=False).result == R.LIKELY_QUALIFIED


def test_gwa_lower_is_better():
    assert evaluate(StudentFacts(gwa=2.1), [crit(K.MAX_GWA, num=2.0)], scholarship_verified=True).result == R.NOT_QUALIFIED
    assert evaluate(StudentFacts(gwa=1.25), [crit(K.MAX_GWA, num=2.0)], scholarship_verified=True).result == R.QUALIFIED


def test_explicit_mismatch_is_authoritative():
    o = evaluate(STUDENT, [crit(K.PROVINCE, "Cebu"), crit(K.MAX_GWA, num=2.0)], scholarship_verified=True)
    assert o.result == R.NOT_QUALIFIED and "location" in o.summary


def test_ai_interpreted_mismatch_needs_verification_not_rejection():
    o = evaluate(STUDENT, [crit(K.COURSE, "Agriculture", prov=P.AI_INTERPRETED)], scholarship_verified=True)
    assert o.result == R.LIKELY_QUALIFIED and outcomes(o)["Course / program"] == "VERIFY"


def test_missing_profile_data():
    o = evaluate(StudentFacts(province="Laguna"), [crit(K.PROVINCE, "Laguna"), crit(K.MAX_INCOME, num=20000)], scholarship_verified=True)
    assert o.result == R.NEEDS_MORE_INFORMATION and o.as_dict()["missing"] == ["Household income"]


def test_no_requirements_stated():
    assert evaluate(STUDENT, [], scholarship_verified=True).result == R.UNVERIFIED_REQUIREMENTS


def test_municipality_is_most_specific_level():
    cs = [crit(K.PROVINCE, "Laguna"), crit(K.MUNICIPALITY, "Santa Cruz")]
    assert evaluate(STUDENT, cs, scholarship_verified=True).result == R.QUALIFIED
    other = StudentFacts(province="Laguna", municipality="Calamba")
    assert evaluate(other, cs, scholarship_verified=True).result == R.NOT_QUALIFIED


def test_region_covers_province():
    assert evaluate(StudentFacts(province="Laguna"), [crit(K.REGION, "IV-A")], scholarship_verified=True).result == R.QUALIFIED


def test_percent_grade_scale_is_never_auto_decided():
    o = evaluate(STUDENT, [crit(K.MIN_PERCENT_GRADE, num=85)], scholarship_verified=True)
    assert outcomes(o)["General average"] == "VERIFY"


def test_special_category_privacy():
    cs = [crit(K.SPECIAL_CATEGORY, "4PS")]
    assert evaluate(StudentFacts(), cs, scholarship_verified=True).result == R.NEEDS_MORE_INFORMATION
    assert evaluate(StudentFacts(special_categories={"4PS"}), cs, scholarship_verified=True).result == R.QUALIFIED


def test_age():
    assert evaluate(STUDENT, [crit(K.MAX_AGE, num=18)], scholarship_verified=True, today=date(2026, 12, 14)).result == R.NOT_QUALIFIED


def test_course_families():
    assert course_matches("BS Computer Science", "STEM")
    assert course_matches("BS Civil Engineering", "Engineering")
    assert not course_matches("BS Nursing", "Engineering")
    assert not course_matches("BS Mechanical Engineering", "Civil Engineering")


def test_stated_town_rules_out_other_places_even_with_ai_province():
    from app.services.matching import outside_area
    cs = [crit(K.PROVINCE, "Laguna", prov=P.AI_INTERPRETED), crit(K.MUNICIPALITY, "Pagsanjan")]
    bicol = StudentFacts(region="V", province="Albay", municipality="Legazpi")
    assert evaluate(bicol, cs, scholarship_verified=False).result == R.NOT_QUALIFIED
    S = lambda criteria, **kw: NS(criteria=criteria, source=None, title="", provider=None, **kw)
    assert outside_area(S(cs), bicol) and not outside_area(S([crit(K.REGION, "V")]), bicol) and not outside_area(S([]), bicol)


def test_barangay_and_town_search_finds_limit_the_area():
    from app.services.matching import outside_area
    st = StudentFacts(region="V", province="Albay", municipality="Legazpi City", barangay="Bitano")
    S = lambda criteria, title="", key=None: NS(
        criteria=criteria, title=title, provider=None,
        source=NS(config={"town_search": key}) if key else None)
    assert not outside_area(S([crit(K.MUNICIPALITY, "Legazpi"), crit(K.BARANGAY, "Bitano")]), st)
    assert outside_area(S([crit(K.MUNICIPALITY, "Legazpi"), crit(K.BARANGAY, "Rawis")]), st)
    assert outside_area(S([crit(K.MUNICIPALITY, "Daraga"), crit(K.BARANGAY, "Bitano")]), st)  # same name, other town
    assert outside_area(S([], "Iloilo City Scholarship Program", "Iloilo City|Iloilo"), st)
    assert not outside_area(S([], "DOST SEI Scholarship 2027", "Iloilo City|Iloilo"), st)  # national find stays


def test_known_province_rules_out_other_towns_without_own_town():
    from app.services.matching import outside_area
    st = StudentFacts(region="V", province="Albay")  # no town or barangay filled in
    S = lambda criteria: NS(criteria=criteria, source=None, title="", provider=None)
    ascent = [crit(K.REGION, "NCR", prov=P.AI_INTERPRETED), crit(K.MUNICIPALITY, "Quezon City"), crit(K.MUNICIPALITY, "Manila")]
    tesda = [crit(K.PROVINCE, "Iloilo"), crit(K.MUNICIPALITY, "Anilao")]
    assert outside_area(S(ascent), st) and outside_area(S(tesda), st)
    assert not outside_area(S([crit(K.PROVINCE, "Albay"), crit(K.MUNICIPALITY, "Daraga")]), st)  # own province: ask for town


def test_town_names_written_differently_are_one_place_and_prefixes_are_not():
    from app.ph_geo import TOWNS, town_key
    assert town_key("City of Calamba") == town_key("Calamba City") == town_key("Calamba")
    assert town_key("Sta. Cruz") == town_key("Santa Cruz")
    assert town_key("San Jose") != town_key("San Jose del Monte City")
    assert "Santa Cruz" in TOWNS["Laguna"] and "Biñan City" in TOWNS["Laguna"] and len(TOWNS["Metro Manila"]) == 17
    assert "Cotabato City" in TOWNS["Maguindanao del Norte"]
