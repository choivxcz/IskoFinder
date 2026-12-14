from app.services.dedupe import canonical_url, fingerprint, is_duplicate


def test_fingerprint_ignores_years_and_noise():
    assert fingerprint("DOST Merit Scholarship Program 2026", "Science Agency") == fingerprint("dost merit scholarship 2027", "science agency")


def test_canonical_url_strips_tracking():
    assert canonical_url("https://www.Example.org/a/?utm_source=fb&id=3#x") == canonical_url("https://example.org/a?id=3")


def test_similar_titles_same_provider_are_duplicates():
    assert is_duplicate("Lakeshore Academic Excellence Scholarship", "Lakeshore Foundation", None,
                        "Lakeshore Academic Excellence Scholarship opens", "Lakeshore Foundation", None)[0]


def test_same_title_different_provider_not_duplicate():
    assert not is_duplicate("Merit Scholarship", "Alpha Foundation", "https://a.org/1",
                            "Merit Scholarship for Engineers", "Beta Corp", "https://b.org/1")[0]


def test_same_url_is_duplicate():
    assert is_duplicate("A", None, "https://x.org/p?utm_medium=s", "B", None, "https://x.org/p")[0]
