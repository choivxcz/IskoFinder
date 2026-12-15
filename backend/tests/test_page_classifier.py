from app.ml import page_classifier as pc

YES = [("DOST-SEI Undergraduate Scholarship now open", "Applications are open until March 31. Qualified incoming freshmen may apply online. Requirements: grades, income certificate."),
       ("City scholarship program application", "The city government invites qualified students to apply for the educational assistance program. Submit requirements at city hall."),
       ("Foundation scholarship call for applicants", "Apply now for the foundation scholarship. Stipend and tuition for college students. Deadline of application is June 15."),
       ("CHED merit scholarship application period", "CHED announces the application period for the merit scholarship. Eligible applicants must submit documents before the deadline.")]
NO = [("Scholars receive awards at ceremony", "The mayor congratulated the graduating scholars during the recognition ceremony held at the plaza yesterday."),
      ("List of passers released", "The results of the qualifying exam are out. See the list of passers and their schools below."),
      ("Top 10 study tips for students", "Here are our favourite study tips. Sleep well, take notes and review every night before exams."),
      ("Scholar alumni share their stories", "Former scholars shared their stories at the alumni homecoming, recalling their years in the program.")]


def test_model_separates_announcements_from_news():
    docs = [pc.features(t, x) for t, x in YES + NO]
    model = pc.train(docs, [1] * len(YES) + [0] * len(NO), min_df=1)
    yes = pc.score(model, pc.features("Provincial scholarship now accepting applicants", "Qualified students may apply; submit requirements before the deadline."))
    no = pc.score(model, pc.features("Scholars honored at ceremony", "The graduating scholars were congratulated at the recognition ceremony."))
    assert yes > 0.5 > no


def test_gate_passes_everything_without_a_model(monkeypatch):
    monkeypatch.setattr(pc, "load", lambda: None)
    assert pc.gate("Anything", "at all") is None


def test_gate_skips_only_below_threshold(monkeypatch):
    model = pc.train([pc.features(t, x) for t, x in YES + NO], [1] * len(YES) + [0] * len(NO), min_df=1)
    model["meta"] = {"gate_threshold": 0.3}
    monkeypatch.setattr(pc, "load", lambda: model)
    assert pc.gate(*YES[0]) is None
    assert pc.gate("Scholars honored at ceremony", "The graduating scholars were congratulated at the recognition ceremony.").startswith("IskolarFinder page classifier")
