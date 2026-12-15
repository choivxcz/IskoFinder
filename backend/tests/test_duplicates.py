"""Built-in duplicate checker: the model's judgement and the staff review endpoints."""
from app.db import SessionLocal
from app.ml import duplicates as d
from app.models import Provider, Role, Scholarship

from .test_api import register, staff

CHED = "Commission on Higher Education"


def rec(title, provider=CHED, url=""):
    return {"title": title, "provider": provider, "url": url}


def test_model_flags_same_program_and_spares_sibling_programs():
    assert d.load() is not None
    same = d.predict(rec("CHED Tulong Dunong Scholarship 2027"), rec("Tulong Dunong Program (TDP)"))
    assert same >= d.THRESHOLD
    assert d.predict(rec("CHED Merit Scholarship Program (CMSP)"), rec("Bagong Pilipinas Merit Scholarship Program (BPMSP)")) < d.THRESHOLD
    assert d.predict(rec("Tertiary Education Subsidy (TES)"), rec("Tulong Dunong Program (TDP)")) < d.THRESHOLD
    a, b = rec("SM College Scholarship", "SM Foundation"), rec("SM Foundation College Scholarship 2027", "SM Foundation Inc.")
    assert d.predict(a, b) == d.predict(b, a) >= d.THRESHOLD


def _two_records():
    with SessionLocal() as db:
        p = Provider(name="Land Bank of the Philippines")
        db.add(p)
        db.flush()
        a = Scholarship(title="Iskolar ng LANDBANK Program", provider_id=p.id, fingerprint="a")
        b = Scholarship(title="Iskolar ng LANDBANK Program (ILP) 2027", provider_id=p.id, fingerprint="b")
        db.add_all([a, b])
        db.commit()
        return a.id, b.id


def test_staff_see_and_dismiss_possible_duplicates(client):
    a, b = _two_records()
    assert client.get("/api/admin/duplicates", headers=register(client)).status_code == 403
    h = staff(client, Role.VERIFIER, "verifier@example.org")
    pairs = client.get("/api/admin/duplicates", headers=h).json()["pairs"]
    assert {(p["a"]["id"], p["b"]["id"]) for p in pairs} & {(a, b), (b, a)}
    assert client.post(f"/api/admin/duplicates/{a}/{b}/dismiss", headers=h).status_code == 200
    pairs = client.get("/api/admin/duplicates", headers=h).json()["pairs"]
    assert not {(p["a"]["id"], p["b"]["id"]) for p in pairs} & {(a, b), (b, a)}
