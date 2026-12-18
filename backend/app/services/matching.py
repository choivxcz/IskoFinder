"""Rule-based eligibility engine. Deterministic and explainable: every criterion yields
MATCH / NO_MATCH / MISSING / VERIFY with a sentence saying why. The compatibility score is a share of
satisfied requirements, never a probability of being awarded."""
from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import date
from types import SimpleNamespace

from ..models import CriterionKind as K, EduLevel, MatchResult as R, Provenance, VerificationStatus
from ..ph_geo import REGIONS, canonical_province, norm, region_of, town_key

WEIGHTS = {K.REGION: 3, K.PROVINCE: 3, K.MUNICIPALITY: 3, K.EDUCATION_LEVEL: 3, K.COURSE: 2, K.YEAR_LEVEL: 1,
           K.MAX_GWA: 2, K.MIN_PERCENT_GRADE: 2, K.MAX_INCOME: 2, K.MIN_AGE: 1, K.MAX_AGE: 1, K.CITIZENSHIP: 1,
           K.SPECIAL_CATEGORY: 2, K.OTHER: 1}
LABELS = {"GEOGRAPHY": "Location", K.EDUCATION_LEVEL: "Educational level", K.COURSE: "Course / program",
          K.YEAR_LEVEL: "Year level", K.MAX_GWA: "Academic grade (GWA)", K.MIN_PERCENT_GRADE: "General average",
          K.MAX_INCOME: "Household income", K.MIN_AGE: "Minimum age", K.MAX_AGE: "Maximum age",
          K.CITIZENSHIP: "Citizenship", K.SPECIAL_CATEGORY: "Special eligibility", K.OTHER: "Other requirement"}
EDU_LABEL = {"SENIOR_HIGH": "Senior high school", "COLLEGE": "College", "GRADUATE": "Graduate studies", "VOCATIONAL": "Tech-voc"}
STEM = {"engineering", "science", "computer", "information technology", "mathematics", "math", "physics", "chemistry",
        "biology", "statistics", "agriculture", "fisheries", "forestry", "geology", "technology", "data", "stem"}
GEO = {K.REGION, K.PROVINCE, K.MUNICIPALITY, K.BARANGAY}


@dataclass
class StudentFacts:
    """What the engine is allowed to see. Built from the profile; sensitive fields only with consent."""
    region: str | None = None
    province: str | None = None
    municipality: str | None = None
    barangay: str | None = None
    education_level: str | None = None
    course: str | None = None
    year_level: int | None = None
    gwa: float | None = None
    birth_date: date | None = None
    citizenship: str | None = None
    monthly_income: float | None = None
    special_categories: set[str] | None = None  # None = not disclosed


@dataclass
class Check:
    key: str
    label: str
    requirement: str
    outcome: str  # MATCH | NO_MATCH | MISSING | VERIFY
    explanation: str
    provenance: str
    weight: int


@dataclass
class Outcome:
    result: R
    score: float
    checks: list[Check] = field(default_factory=list)
    summary: str = ""

    def as_dict(self) -> dict:
        d = asdict(self)
        d["result"] = self.result.value
        d["matched"] = [c["label"] for c in d["checks"] if c["outcome"] == "MATCH"]
        d["unmatched"] = [c["label"] for c in d["checks"] if c["outcome"] == "NO_MATCH"]
        d["missing"] = [c["label"] for c in d["checks"] if c["outcome"] == "MISSING"]
        d["to_verify"] = [c["label"] for c in d["checks"] if c["outcome"] == "VERIFY"]
        return d


def _age(bd: date | None, today: date) -> int | None:
    if not bd:
        return None
    return today.year - bd.year - ((today.month, today.day) < (bd.month, bd.day))


def course_matches(student_course: str, wanted: str) -> bool:
    s, w = norm(student_course), norm(wanted)
    if not s or not w:
        return False
    if w in s or s in w:
        return True
    if w == "stem":
        return any(k in s for k in STEM)
    st, wt = set(s.split()) - {"bs", "of", "in", "and", "bachelor", "science"}, set(w.split()) - {"bs", "of", "in", "and", "bachelor", "science"}
    return bool(wt) and len(st & wt) / len(wt) >= 0.6


def _wrong_place(rows, st: StudentFacts) -> bool:
    """The student's known province or region already rules the program out, whatever finer place it names."""
    provs = [r.value for r in rows if r.kind == K.PROVINCE]
    regs = [r.value for r in rows if r.kind == K.REGION]
    reg = st.region or region_of(st.province)
    return bool((provs and st.province and canonical_province(st.province) not in provs)
                or (regs and reg and reg not in regs))


def _geo_check(rows, st: StudentFacts) -> tuple[str, str, str]:
    """Evaluate at the most specific level the scholarship states (barangay > municipality > province > region)."""
    brgys = [r for r in rows if r.kind == K.BARANGAY]
    if brgys:
        allowed = [r.value for r in brgys]
        req = "Resident of Barangay " + ", ".join(allowed)
        if not st.barangay and _wrong_place(rows, st):
            return "NO_MATCH", req, "This scholarship is limited to " + ", ".join(allowed) + ", outside where you live."
        if not st.barangay:
            return "MISSING", req, "Add your barangay to check this requirement."
        ok = any(norm(a) == norm(st.barangay) for a in allowed)
        towns = [r.value for r in rows if r.kind == K.MUNICIPALITY]
        if ok and towns and st.municipality and not any(town_key(a) == town_key(st.municipality) for a in towns):
            ok = False  # same barangay name in another town
        return ("MATCH" if ok else "NO_MATCH", req,
                f"You live in Barangay {st.barangay}." + ("" if ok else " This scholarship is limited to " + ", ".join(allowed) + "."))
    munis = [r for r in rows if r.kind == K.MUNICIPALITY]
    provs = [r for r in rows if r.kind == K.PROVINCE]
    regs = [r for r in rows if r.kind == K.REGION]
    if munis:
        allowed = [r.value for r in munis]
        req = "Resident of " + ", ".join(allowed) + (f" ({', '.join(r.value for r in provs)})" if provs else "")
        if not st.municipality and _wrong_place(rows, st):
            return "NO_MATCH", req, "This scholarship is limited to " + ", ".join(allowed) + ", outside where you live."
        if not st.municipality:
            return "MISSING", req, "Add your municipality/city to check this requirement."
        ok = any(town_key(a) == town_key(st.municipality) for a in allowed)  # not "contains": San Jose is not San Jose del Monte
        if ok and provs and st.province and canonical_province(st.province) not in [r.value for r in provs]:
            ok = False
        return ("MATCH" if ok else "NO_MATCH", req,
                f"You live in {st.municipality}." + ("" if ok else " This scholarship is limited to " + ", ".join(allowed) + "."))
    if provs:
        allowed = [r.value for r in provs]
        req = "Resident of " + ", ".join(allowed)
        if not st.province and _wrong_place(rows, st):
            return "NO_MATCH", req, "This scholarship is limited to " + ", ".join(allowed) + ", outside where you live."
        if not st.province:
            return "MISSING", req, "Add your province to check this requirement."
        ok = canonical_province(st.province) in allowed
        return ("MATCH" if ok else "NO_MATCH", req, f"You live in {st.province}." +
                ("" if ok else " This scholarship is limited to " + ", ".join(allowed) + "."))
    allowed = [r.value for r in regs]
    names = [REGIONS.get(a, (a,))[0] for a in allowed]
    req = "Resident of " + ", ".join(names)
    reg = st.region or region_of(st.province)
    if not reg:
        return "MISSING", req, "Add your region or province to check this requirement."
    ok = reg in allowed
    return ("MATCH" if ok else "NO_MATCH", req, f"You are in {REGIONS.get(reg, (reg,))[0]}." +
            ("" if ok else " This scholarship is limited to " + ", ".join(names) + "."))


def _check_kind(kind: K, rows, st: StudentFacts, today: date) -> tuple[str, str, str]:
    vals = [r.value for r in rows if r.value]
    nums = [r.numeric_value for r in rows if r.numeric_value is not None]
    desc = "; ".join(r.description for r in rows)
    if kind == K.EDUCATION_LEVEL:
        req = " or ".join(EDU_LABEL.get(v, v) for v in vals)
        if not st.education_level:
            return "MISSING", req, "Add your current educational level."
        ok = st.education_level in vals
        return ("MATCH" if ok else "NO_MATCH", req, f"You are in {EDU_LABEL.get(st.education_level, st.education_level)}.")
    if kind == K.COURSE:
        req = "Program: " + ", ".join(vals)
        if not st.course:
            return "MISSING", req, "Add your degree program or course."
        ok = any(course_matches(st.course, v) for v in vals)
        return ("MATCH" if ok else "NO_MATCH", req, f"Your program is {st.course}." +
                ("" if ok else " It is not among the listed eligible programs."))
    if kind == K.YEAR_LEVEL:
        yl = sorted(int(n) for n in nums)
        req = "Year level: " + ", ".join(map(str, yl))
        if st.year_level is None:
            return "MISSING", req, "Add your year level."
        ok = st.year_level in yl
        return ("MATCH" if ok else "NO_MATCH", req, f"You are in year {st.year_level}.")
    if kind == K.MAX_GWA:
        lim = max(nums)
        req = f"GWA of {lim:.2f} or better"
        if st.gwa is None:
            return "MISSING", req, "Add your GWA (1.00-5.00 scale)."
        ok = st.gwa <= lim + 1e-9
        return ("MATCH" if ok else "NO_MATCH", req, f"Your GWA is {st.gwa:.2f}" +
                (f", within the {lim:.2f} requirement." if ok else f", above the {lim:.2f} cut-off (lower is better)."))
    if kind == K.MIN_PERCENT_GRADE:
        lim = min(nums)
        req = f"General average of at least {lim:.0f}%"
        if st.gwa is None:
            return "MISSING", req, "Add your GWA."
        return "VERIFY", req, ("This uses a percentage scale; grade conversions differ between schools, "
                               "so confirm your equivalent with your registrar.")
    if kind == K.MAX_INCOME:
        lim = max(nums)
        req = f"Monthly household income of at most ₱{lim:,.0f}"
        if st.monthly_income is None:
            return "MISSING", req, "Share your household income (optional, encrypted) to check this requirement."
        ok = st.monthly_income <= lim
        return ("MATCH" if ok else "NO_MATCH", req, "Your reported household income is " +
                ("within" if ok else "above") + " the ceiling. Providers usually verify this with an ITR or certificate of indigency.")
    if kind in (K.MIN_AGE, K.MAX_AGE):
        lim = int(nums[0])
        req = f"{'At least' if kind == K.MIN_AGE else 'At most'} {lim} years old"
        age = _age(st.birth_date, today)
        if age is None:
            return "MISSING", req, "Add your date of birth."
        ok = age >= lim if kind == K.MIN_AGE else age <= lim
        return ("MATCH" if ok else "NO_MATCH", req, f"You are {age}.")
    if kind == K.CITIZENSHIP:
        req = "Citizenship: " + ", ".join(vals)
        if not st.citizenship:
            return "MISSING", req, "Add your citizenship."
        ok = any(norm(v) in norm(st.citizenship) or norm(st.citizenship) in norm(v) for v in vals)
        return ("MATCH" if ok else "NO_MATCH", req, f"Your citizenship is {st.citizenship}.")
    if kind == K.SPECIAL_CATEGORY:
        names = {"PWD": "person with disability", "IP": "Indigenous Peoples member", "SOLO_PARENT": "solo parent / child of a solo parent",
                 "4PS": "4Ps beneficiary household"}
        req = "Must be a " + " or ".join(names.get(v, v) for v in vals)
        if st.special_categories is None:
            return "MISSING", req, "This scholarship is for a specific group. You can voluntarily disclose this in your profile."
        ok = bool(st.special_categories & set(vals))
        return ("MATCH" if ok else "NO_MATCH", req, "You " + ("belong" if ok else "did not indicate belonging") + " to this group.")
    # OTHER: free-text requirement; never auto-decided.
    return "VERIFY", desc, "This requirement can't be checked automatically. Confirm it with the provider."


def evaluate(st: StudentFacts, criteria, *, scholarship_verified: bool, today: date | None = None) -> Outcome:
    today = today or date.today()
    checks: list[Check] = []
    groups: dict = {}
    for c in criteria:
        groups.setdefault("GEOGRAPHY" if c.kind in GEO else c.kind, []).append(c)
    for key, rows in groups.items():
        if key == "GEOGRAPHY":
            outcome, req, why = _geo_check(rows, st)
            weight = 3
        else:
            outcome, req, why = _check_kind(key, rows, st, today)
            weight = WEIGHTS[key]
        provs = {r.provenance for r in rows}
        prov = Provenance.AI_INTERPRETED if Provenance.AI_INTERPRETED in provs else (
            Provenance.VERIFIED if provs == {Provenance.VERIFIED} else Provenance.EXPLICIT)
        # The rule engine is authoritative only for explicitly stated (or verified) conditions.
        # A stated place (one non-AI geo row) settles location even if another geo row was AI-read.
        settled = key == "GEOGRAPHY" and provs - {Provenance.AI_INTERPRETED}
        if prov == Provenance.AI_INTERPRETED and outcome in ("MATCH", "NO_MATCH") and not settled:
            why = ("Appears to match. " if outcome == "MATCH" else "May not match. ") + why + \
                  " (This requirement was interpreted from unstructured text, so confirm it with the provider.)"
            outcome = "VERIFY"
        checks.append(Check(key=str(getattr(key, "value", key)), label=LABELS[key], requirement=req, outcome=outcome,
                            explanation=why, provenance=prov.value, weight=weight))

    total = sum(c.weight for c in checks)
    earned = sum(c.weight * (1 if c.outcome == "MATCH" else 0.5 if c.outcome == "VERIFY" else 0) for c in checks)
    score = round(100 * earned / total, 1) if total else 0.0
    outs = {c.outcome for c in checks}
    if not checks:
        result = R.UNVERIFIED_REQUIREMENTS
        summary = "The announcement does not state eligibility requirements, so eligibility cannot be assessed yet."
    elif "NO_MATCH" in outs:
        result = R.NOT_QUALIFIED
        summary = "You do not meet: " + ", ".join(c.label.lower() for c in checks if c.outcome == "NO_MATCH") + "."
    elif "MISSING" in outs:
        result = R.NEEDS_MORE_INFORMATION
        summary = "Complete your profile to check: " + ", ".join(c.label.lower() for c in checks if c.outcome == "MISSING") + "."
    elif "VERIFY" in outs or not scholarship_verified:
        result = R.LIKELY_QUALIFIED
        parts = [c.label.lower() for c in checks if c.outcome == "VERIFY"]
        summary = "You meet every requirement that can be checked automatically" + (
            "; confirm: " + ", ".join(parts) if parts else "") + (
            "." if scholarship_verified else ". This listing hasn't been verified by our team yet.")
    else:
        result = R.QUALIFIED
        summary = "You meet every stated requirement of this verified listing."
    return Outcome(result=result, score=score, checks=checks, summary=summary)


def facts_from_user(user) -> StudentFacts:
    p, f = user.profile, user.financial
    st = StudentFacts()
    if p:
        st = StudentFacts(region=p.region or region_of(p.province), province=p.province, municipality=p.municipality, barangay=p.barangay,
                          education_level=p.education_level.value if p.education_level else None,
                          course=p.course or p.degree_program, year_level=p.year_level, gwa=p.gwa,
                          birth_date=p.birth_date, citizenship=p.citizenship)
    if p and p.consent_sensitive_at and f:
        try:
            st.monthly_income = float(f.monthly_household_income) if f.monthly_household_income else None
        except ValueError:
            st.monthly_income = None
        st.special_categories = set(filter(None, (f.special_categories or "").split(","))) if f.special_categories is not None else None
    return st


def area_rows(s) -> list:
    """The places a scholarship is limited to. A town web-search find with no stated place but the town in its
    title or provider (e.g. "Legazpi City Scholarship") counts as limited to that town."""
    rows = [c for c in s.criteria if c.kind in GEO]
    key = ((s.source.config or {}).get("town_search") if getattr(s, "source", None) else None) or ""
    if rows or "|" not in key:
        return rows
    town, prov = key.split("|", 1)
    if norm(town) not in norm(f"{s.title or ''} {s.provider.name if s.provider else ''}"):
        return rows
    return [SimpleNamespace(kind=K.MUNICIPALITY, value=town)] + ([SimpleNamespace(kind=K.PROVINCE, value=prov)] if prov else [])


def outside_area(s, st: StudentFacts) -> bool:
    """True when a program is limited to a place the student does not live in."""
    rows = area_rows(s)
    return bool(rows) and _geo_check(rows, st)[0] == "NO_MATCH"


def is_verified(s) -> bool:
    return s.verification_status == VerificationStatus.VERIFIED
