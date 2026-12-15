from datetime import date

from app.ml import question_intent
from app.models import ApplicationPeriod, Requirement, Scholarship, ScholarshipStatus, VerificationStatus
from app.services.composer import compose


def _s(id_, title, closes=None, docs=()):
    s = Scholarship(id=id_, title=title, status=ScholarshipStatus.OPEN, verification_status=VerificationStatus.VERIFIED,
                    fingerprint=str(id_), criteria=[], benefits=[], requirements=[Requirement(name=d) for d in docs],
                    periods=[ApplicationPeriod(closes_on=closes, is_current=True)] if closes else [])
    return s


def test_model_reads_question_types():
    assert question_intent.predict("Kailan ang deadline ng DOST?")[0] == "deadline"
    assert question_intent.predict("What documents do I need?")[0] == "requirements"
    assert question_intent.predict("magkano ang allowance")[0] == "benefits"


def test_deadline_answer_sorts_by_closing_date():
    hits = [_s(1, "Late Grant", date(2027, 3, 1)), _s(2, "Early Grant", date(2027, 1, 10)), _s(3, "No Date Grant"), _s(4, "Another Undated Grant")]
    text, _, intent = compose("Which of these close soonest? deadline", hits, {}, None, today=date(2027, 1, 1))
    assert intent == "deadline"
    assert text.index("[#2]") < text.index("[#1]") < text.index("[#3]")
    assert "9 days left" in text and "deadline not announced" in text


def test_requirements_answer_lists_only_recorded_documents():
    text, _, _ = compose("What documents do I need?", [_s(1, "City Grant", docs=["Birth certificate", "Report card"]), _s(2, "Other")], {}, None)
    assert "Birth certificate" in text and "Report card" in text
    assert "doesn't list documents" in text
