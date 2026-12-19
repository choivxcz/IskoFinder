"""API integration: auth, RBAC, privacy/consent, discovery directory, tracker, admin verification, assistant, graph."""
from app import totp
from app.db import SessionLocal
from app.models import Role, Scholarship, User
from app.security import hash_password
from app.services.connectors import FetchedItem
from app.services.pipeline import ingest
from app.synthetic import announcements

A = {a["key"]: a for a in announcements()}


def seed(keys=("complete", "conflict", "course", "municipal", "gwa", "no_deadline")):
    with SessionLocal() as db:
        from app.models import ProviderType, Source, SourceKind
        src = Source(name="t", kind=SourceKind.MANUAL, category=ProviderType.OTHER)
        db.add(src)
        db.flush()
        ids = {k: ingest(db, FetchedItem(url=A[k]["url"], title=A[k]["title"], text=A[k]["text"]), src, None)[1].id for k in keys}
        db.commit()
        return ids


def register(client, email="juan@example.org"):
    r = client.post("/api/auth/register", json={"email": email, "password": "correct horse battery", "full_name": "Juan",
                                                 "accept_privacy": True})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def staff(client, role=Role.ADMIN, email="admin@example.org"):
    """A staff account with two-step sign-in on, signed in the real way: password, then an authenticator code."""
    secret = totp.new_secret()
    with SessionLocal() as db:
        db.add(User(email=email, password_hash=hash_password("admin-password-1"), full_name="Admin", role=role,
                    totp_secret=secret, totp_enabled=True))
        db.commit()
    r = client.post("/api/auth/login", json={"email": email, "password": "admin-password-1"})
    r = client.post("/api/auth/2fa/login", json={"mfa_token": r.json()["mfaToken"], "code": totp.code_at(secret, totp.now_step())})
    return {"Authorization": f"Bearer {r.json()['token']}"}


PROFILE = {"province": "Laguna", "municipality": "Santa Cruz", "education_level": "COLLEGE", "course": "BS Computer Science",
           "year_level": 1, "gwa": 1.5, "citizenship": "Filipino", "birth_date": "2007-05-01"}


def test_auth_flow_and_errors(client):
    assert client.post("/api/auth/register", json={"email": "x@example.org", "password": "short", "full_name": "X",
                                                   "accept_privacy": True}).status_code == 422
    assert client.post("/api/auth/register", json={"email": "x@example.org", "password": "long enough pw", "full_name": "X",
                                                   "accept_privacy": False}).status_code == 422
    h = register(client)
    assert client.post("/api/auth/register", json={"email": "JUAN@example.org", "password": "another pass 1", "full_name": "JJ",
                                                   "accept_privacy": True}).status_code == 409
    assert client.get("/api/auth/me", headers=h).json()["role"] == "STUDENT"
    assert client.post("/api/auth/login", json={"email": "juan@example.org", "password": "wrong password"}).status_code == 401
    # cookie session works too (web app)
    r = client.post("/api/auth/login", json={"email": "juan@example.org", "password": "correct horse battery"})
    assert "if_session" in r.cookies and client.get("/api/auth/me").status_code == 200


def test_rbac(client):
    h = register(client)
    assert client.get("/api/admin/overview", headers=h).status_code == 403
    client.cookies.clear()  # register() also set the session cookie
    assert client.get("/api/admin/overview").status_code == 401
    v = staff(client, Role.VERIFIER, "v@example.org")
    assert client.get("/api/admin/overview", headers=v).status_code == 200
    assert client.post("/api/admin/sources", headers=v, json={"name": "x", "kind": "RSS", "url": "https://a.org/rss"}).status_code == 403


def test_login_rate_limited(client):
    codes = [client.post("/api/auth/login", json={"email": "n@example.org", "password": "x"}).status_code for _ in range(12)]
    assert codes[-1] == 429


def test_profile_drives_recommendations_and_detail(client):
    ids = seed()
    h = register(client)
    assert client.put("/api/me/profile", headers=h, json={**PROFILE, "province": "Atlantis"}).status_code == 422
    p = client.put("/api/me/profile", headers=h, json=PROFILE).json()
    assert p["region"] == "IV-A"
    recs = client.get("/api/me/recommendations", headers=h).json()["items"]
    rec_ids = [r["id"] for r in recs]
    assert ids["complete"] in rec_ids and ids["conflict"] not in rec_ids  # Cebu-only grant excluded
    d = client.get(f"/api/scholarships/{ids['complete']}", headers=h).json()
    assert d["match"]["result"] == "NEEDS_MORE_INFORMATION" and "Household income" in d["match"]["missing"]
    assert d["eligibility"] and all(e["provenance"] in ("EXPLICIT", "AI_INTERPRETED", "VERIFIED") for e in d["eligibility"])
    dash = client.get("/api/me/dashboard", headers=h).json()
    assert dash["profileComplete"] and dash["headline"]["total"] >= 1


def test_sensitive_data_requires_consent_and_can_be_erased(client):
    ids = seed(("complete",))
    h = register(client)
    client.put("/api/me/profile", headers=h, json=PROFILE)
    assert client.put("/api/me/financial", headers=h, json={"consent": False, "monthly_household_income": 1}).status_code == 400
    p = client.put("/api/me/financial", headers=h, json={"consent": True, "monthly_household_income": 12000, "special_categories": []}).json()
    assert p["financial"]["monthlyHouseholdIncome"] == 12000
    d = client.get(f"/api/scholarships/{ids['complete']}", headers=h).json()
    assert d["match"]["result"] in ("LIKELY_QUALIFIED", "QUALIFIED")
    with SessionLocal() as db:  # encrypted at rest
        raw = db.execute(__import__("sqlalchemy").text("select monthly_household_income from financial_profiles")).scalar()
        assert raw and "12000" not in raw
    p = client.delete("/api/me/financial", headers=h).json()
    assert p["financial"] is None and p["sensitiveConsentAt"] is None


def test_export_and_delete_account(client):
    h = register(client)
    client.put("/api/me/profile", headers=h, json=PROFILE)
    exp = client.get("/api/me/export", headers=h).json()
    assert exp["account"]["email"] == "juan@example.org" and exp["profile"]["province"] == "Laguna"
    assert client.delete("/api/me", headers=h).status_code == 200
    client.cookies.clear()
    assert client.get("/api/auth/me", headers=h).status_code == 401


def test_directory_filters_and_search(client):
    ids = seed()
    all_ = client.get("/api/scholarships").json()
    assert all_["total"] == len(ids)
    laguna = {i["id"] for i in client.get("/api/scholarships", params={"province": "Laguna"}).json()["items"]}
    assert ids["complete"] in laguna and ids["conflict"] not in laguna and ids["no_deadline"] in laguna  # nationwide included
    agri = {i["id"] for i in client.get("/api/scholarships", params={"course": "BS Agriculture"}).json()["items"]}
    assert ids["course"] in agri and ids["complete"] not in agri
    hits = client.get("/api/scholarships", params={"q": "agriculture fisheries"}).json()["items"]
    assert hits[0]["id"] == ids["course"]
    monthly = {i["id"] for i in client.get("/api/scholarships", params={"benefit": "MONTHLY_ALLOWANCE"}).json()["items"]}
    assert ids["course"] in monthly and ids["conflict"] not in monthly
    upcoming = client.get("/api/scholarships", params={"status": "UPCOMING"}).json()["items"]
    assert [i["id"] for i in upcoming] == [ids["municipal"]]
    st = client.get("/api/stats").json()
    assert st["total"] == len(ids) and st["demoRecords"] == 0


def test_application_tracker_and_checklist(client):
    ids = seed(("complete",))
    h = register(client)
    app_ = client.post("/api/me/applications", headers=h, json={"scholarship_id": ids["complete"]}).json()
    assert len(app_["documents"]) == 5 and app_["status"] == "PLANNING"
    doc = app_["documents"][0]["id"]
    app_ = client.patch(f"/api/me/applications/{app_['id']}/documents/{doc}", headers=h, json={"is_ready": True}).json()
    assert app_["documents"][0]["isReady"]
    app_ = client.patch(f"/api/me/applications/{app_['id']}", headers=h, json={"status": "SUBMITTED", "notes": "sent"}).json()
    assert app_["submittedAt"]
    assert client.get("/api/me/saved", headers=h).json()["items"][0]["id"] == ids["complete"]
    other = register(client, "maria@example.org")
    assert client.patch(f"/api/me/applications/{app_['id']}", headers=other, json={"notes": "x"}).status_code == 404


def test_admin_verification_workflow(client):
    ids = seed(("complete", "duplicate", "conflict"))
    adm = staff(client)
    q = client.get("/api/admin/scholarships", headers=adm, params={"verification": "PENDING"}).json()["items"]
    assert {i["id"] for i in q} == {ids["complete"], ids["conflict"]}  # duplicate merged automatically
    # conflict must be resolved before approval
    assert client.post(f"/api/admin/scholarships/{ids['conflict']}/verify", headers=adm, json={"action": "APPROVE"}).status_code == 409
    d = client.patch(f"/api/admin/scholarships/{ids['conflict']}", headers=adm,
                     json={"closes_on": "2099-01-31", "clear_conflicts": True, "notes": "Confirmed with provider"}).json()
    assert d["status"] == "OPEN" and d["periods"][-1]["provenance"] == "VERIFIED"
    r = client.post(f"/api/admin/scholarships/{ids['conflict']}/verify", headers=adm, json={"action": "APPROVE"}).json()
    assert r["verification"] == "VERIFIED"
    det = client.get(f"/api/admin/scholarships/{ids['complete']}", headers=adm).json()
    assert len(det["announcements"]) == 2 and det["announcements"][0]["extraction"]["method"] == "HEURISTIC"
    client.post(f"/api/admin/scholarships/{ids['complete']}/verify", headers=adm, json={"action": "FLAG", "notes": "fake"})
    assert client.get(f"/api/scholarships/{ids['complete']}").status_code == 404
    ov = client.get("/api/admin/overview", headers=adm).json()
    assert ov["totals"]["flagged"] == 1
    assert client.get("/api/admin/audit", headers=adm).json()["items"][0]["action"].startswith("SCHOLARSHIP_")


def test_manual_announcement_and_sources(client):
    adm = staff(client)
    r = client.post("/api/admin/announcements", headers=adm, json={"text": A["course"]["text"], "url": A["course"]["url"]}).json()
    assert r["outcome"] == "CREATED"
    s = client.post("/api/admin/sources", headers=adm, json={"name": "FB page", "kind": "FACEBOOK_PAGE", "url": "somepage"}).json()
    assert s["enabled"] and "config" in s
    assert client.post("/api/admin/sources", headers=adm, json={"name": "bad", "kind": "RSS", "url": "not a url"}).status_code == 422


def test_assistant_answers_only_from_records(client):
    ids = seed()
    h = register(client)
    client.put("/api/me/profile", headers=h, json=PROFILE)
    r = client.post("/api/assistant/chat", headers=h, json={"message": "Find scholarships for agriculture students with monthly allowance"}).json()
    assert r["mode"] == "builtin"  # no API key in tests: our own question model and composer answer
    assert r["citations"] and all(c["id"] in ids.values() for c in r["citations"])
    assert r["citations"][0]["id"] == ids["course"] and r["citations"][0]["source_url"] == A["course"]["url"]
    first = r["citations"][0]["id"]
    hist = [{"role": "user", "content": "agriculture scholarships"}, {"role": "assistant", "content": f"- **X** [#{first}] and [#999999]"}]
    r2 = client.post("/api/assistant/chat", headers=h, json={"message": "Which of these close this month?", "history": hist}).json()
    assert [c["id"] for c in r2["citations"]] == [first]  # only programs the last answer listed, and only real visible ones


def test_knowledge_graph(client):
    seed()
    h = register(client)
    client.put("/api/me/profile", headers=h, json=PROFILE)
    g = client.get("/api/graph", headers=h).json()
    types = {n["type"] for n in g["nodes"]}
    assert {"student", "scholarship", "provider", "province"} <= types
    assert any(e["type"] == "MATCHES" for e in g["edges"])


def test_health_reports_unconfigured_integrations(client):
    h = client.get("/api/health").json()
    assert h["ai"]["configured"] is False and h["integrations"]["facebookGraph"] is False


def test_login_accepts_reserved_domain_accounts(client, db):
    # Demo accounts use a .local domain, which strict email validation rejects; sign-in must still work.
    from app.models import User, Role
    from app.security import hash_password
    db.add(User(email="student@demo.iskolarfinder.local", full_name="Demo", password_hash=hash_password("demo-student-pass"), role=Role.STUDENT))
    db.commit()
    r = client.post("/api/auth/login", json={"email": "student@demo.iskolarfinder.local", "password": "demo-student-pass"})
    assert r.status_code == 200, r.text


def test_town_search_needs_sign_in_and_valid_province(client):
    assert client.get("/api/town-search", params={"municipality": "Pagsanjan", "province": "Laguna"}).json()["state"] == "new"
    assert client.post("/api/town-search", json={"municipality": "Pagsanjan", "province": "Laguna"}).status_code == 401
    assert client.get("/api/town-search", params={"municipality": "Pagsanjan", "province": "Atlantis"}).status_code == 422
    assert client.get("/api/town-search", params={"province": "Laguna"}).json() == {"state": "new", "town": "Laguna", "province": "Laguna", "found": 0}


def test_activity_feed_is_public_and_real(client):
    r = client.get("/api/activity")
    assert r.status_code == 200 and set(r.json()) == {"scans", "newest"}


def test_web_search_needs_sign_in(client):
    assert client.get("/api/web-search", params={"query": "OWWA"}).json()["state"] == "new"
    assert client.post("/api/web-search", json={"query": "OWWA"}).status_code == 401
    assert client.get("/api/web-search", params={"query": "x"}).status_code == 422


def test_security_hardening(client, monkeypatch):
    import httpx, pytest
    from types import SimpleNamespace as NS
    from app.serializers import _web
    from app.services import connectors
    # Unsafe link schemes never leave the API.
    assert _web("javascript:alert(1)") is None and _web(" JAVASCRIPT:x") is None and _web("https://x.ph/a") == "https://x.ph/a"
    # Chat history is typed: an invented role is rejected, not passed to the model.
    r = client.post("/api/assistant/chat", json={"message": "hello there", "history": [{"role": "system", "content": "x"}]})
    assert r.status_code == 422
    # A public page that redirects to an internal address is refused on the redirect hop.
    monkeypatch.setattr(connectors.socket, "getaddrinfo",
                        lambda host, *_: [(0, 0, 0, "", ("127.0.0.1" if host == "internal.test" else "93.184.216.34", 0))])
    def handler(req):
        return httpx.Response(302, headers={"location": "http://internal.test/"}) if req.url.host == "public.test" else httpx.Response(200)
    c = connectors._client()
    c._transport = httpx.MockTransport(handler)
    with pytest.raises(ValueError, match="internal"):
        c.get("http://public.test/")
    # Many wrong passwords for one account are throttled even across addresses.
    codes = [client.post("/api/auth/login", json={"email": "victim@x.ph", "password": "nope-nope"},
                         headers={"x-forwarded-for": f"10.0.0.{i}"}).status_code for i in range(11)]
    assert codes[-1] == 429


def test_logout_revokes_the_token(client):
    r = client.post("/api/auth/register", json={"email": "revoke@x.ph", "password": "long-enough-pw", "full_name": "Re Voke", "accept_privacy": True})
    assert r.status_code == 200, r.text
    tok = r.json()["token"]
    h = {"authorization": f"Bearer {tok}"}
    assert client.get("/api/auth/me", headers=h).status_code == 200
    client.post("/api/auth/logout", headers=h)
    client.cookies.clear()
    assert client.get("/api/auth/me", headers=h).status_code == 401  # a copied token is dead after logout


def test_filler_word_search_is_not_empty(client, db):
    from app.services import pipeline
    from tests.test_pipeline import item
    pipeline.ingest(db, item("complete"), None, None)
    db.commit()
    total = client.get("/api/scholarships").json()["total"]
    assert total >= 1 and client.get("/api/scholarships", params={"q": "scholarship"}).json()["total"] == total


def test_own_area_by_default_but_searched_place_shows_its_programs(client):
    ids = seed()
    h = register(client)
    client.put("/api/me/profile", headers=h, json=PROFILE | {"province": "Albay", "municipality": "Legazpi City"})
    mine = {i["id"] for i in client.get("/api/scholarships", headers=h).json()["items"]}
    assert ids["complete"] not in mine and ids["no_deadline"] in mine  # Laguna-only hidden, nationwide kept
    laguna = {i["id"] for i in client.get("/api/scholarships", headers=h, params={"province": "Laguna"}).json()["items"]}
    assert ids["complete"] in laguna
    near = {i["id"] for i in client.get("/api/scholarships", headers=h, params={"scope": "province"}).json()["items"]}
    assert ids["complete"] not in near  # "My province" chip is not a searched place
    title = client.get(f"/api/scholarships/{ids['complete']}").json()["title"]
    get = lambda **p: {i["id"] for i in client.get("/api/scholarships", headers=h, params=p).json()["items"]}
    assert ids["complete"] in get(q=title)  # searching a name reaches other places
    assert ids["complete"] not in get(q=title, scope="province") and ids["complete"] not in get(q="scholarship")
    assert ids["complete"] not in {i["id"] for i in client.get("/api/me/dashboard", headers=h).json()["recommended"]}


def test_own_area_comes_before_nationwide(client):
    ids = seed()
    h = register(client)
    client.put("/api/me/profile", headers=h, json=PROFILE)
    order = [i["id"] for i in client.get("/api/scholarships", headers=h).json()["items"]]
    assert order.index(ids["complete"]) < order.index(ids["no_deadline"])


def test_only_confirmed_application_links_reach_students(client, db):
    from app.models import VerificationStatus as V
    from app.services.pipeline import is_official
    assert is_official("https://www.tesda.gov.ph/x") and is_official("https://jlss.science-scholarships.ph/")
    for bad in ("https://chedscholarship.com/", "https://ched.gov.ph.evil.com/", "https://evil-landbank.com/", "https://forms.gle/x", "javascript:alert(1)", None):
        assert not is_official(bad), bad
    sid = seed(("complete",))["complete"]
    s = db.get(Scholarship, sid)
    s.application_url, s.verification_status = "https://forms.gle/x", V.PENDING
    db.commit()
    d = client.get(f"/api/scholarships/{sid}").json()
    assert d["applicationUrl"] is None and d["applicationUrlUnconfirmed"]
    assert client.get(f"/api/admin/scholarships/{sid}", headers=staff(client)).json()["applicationUrl"] == "https://forms.gle/x"
    client.cookies.clear()
    s.verification_status = V.VERIFIED
    db.commit()
    assert client.get(f"/api/scholarships/{sid}").json()["applicationUrl"] == "https://forms.gle/x"  # staff approved it


def test_region_search_includes_programs_limited_to_its_provinces(client):
    from app.ph_geo import region_of
    ids = seed(("complete", "conflict"))  # Laguna-only and Cebu-only programs
    got = {s["id"] for s in client.get("/api/scholarships", params={"region": region_of("Laguna")}).json()["items"]}
    assert ids["complete"] in got and ids["conflict"] not in got
