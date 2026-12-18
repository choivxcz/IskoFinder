"""Philippine regions -> provinces (PSGC, incl. the 2024 Negros Island Region), and provinces -> cities/municipalities.
Towns: data/ph_towns.json, built from PSA PSGC (via psgc.cloud, Dec 2026); independent cities are listed under the
province they sit in, and NCR cities under "Metro Manila"."""
import json
import re
import unicodedata
from pathlib import Path

REGIONS: dict[str, tuple[str, list[str]]] = {
    "NCR": ("National Capital Region", ["Metro Manila"]),
    "CAR": ("Cordillera Administrative Region", ["Abra", "Apayao", "Benguet", "Ifugao", "Kalinga", "Mountain Province"]),
    "I": ("Ilocos Region", ["Ilocos Norte", "Ilocos Sur", "La Union", "Pangasinan"]),
    "II": ("Cagayan Valley", ["Batanes", "Cagayan", "Isabela", "Nueva Vizcaya", "Quirino"]),
    "III": ("Central Luzon", ["Aurora", "Bataan", "Bulacan", "Nueva Ecija", "Pampanga", "Tarlac", "Zambales"]),
    "IV-A": ("CALABARZON", ["Batangas", "Cavite", "Laguna", "Quezon", "Rizal"]),
    "IV-B": ("MIMAROPA", ["Marinduque", "Occidental Mindoro", "Oriental Mindoro", "Palawan", "Romblon"]),
    "V": ("Bicol Region", ["Albay", "Camarines Norte", "Camarines Sur", "Catanduanes", "Masbate", "Sorsogon"]),
    "VI": ("Western Visayas", ["Aklan", "Antique", "Capiz", "Guimaras", "Iloilo"]),
    "NIR": ("Negros Island Region", ["Negros Occidental", "Negros Oriental", "Siquijor"]),
    "VII": ("Central Visayas", ["Bohol", "Cebu"]),
    "VIII": ("Eastern Visayas", ["Biliran", "Eastern Samar", "Leyte", "Northern Samar", "Samar", "Southern Leyte"]),
    "IX": ("Zamboanga Peninsula", ["Zamboanga del Norte", "Zamboanga del Sur", "Zamboanga Sibugay"]),
    "X": ("Northern Mindanao", ["Bukidnon", "Camiguin", "Lanao del Norte", "Misamis Occidental", "Misamis Oriental"]),
    "XI": ("Davao Region", ["Davao de Oro", "Davao del Norte", "Davao del Sur", "Davao Occidental", "Davao Oriental"]),
    "XII": ("SOCCSKSARGEN", ["Cotabato", "Sarangani", "South Cotabato", "Sultan Kudarat"]),
    "XIII": ("Caraga", ["Agusan del Norte", "Agusan del Sur", "Dinagat Islands", "Surigao del Norte", "Surigao del Sur"]),
    # Sulu kept here pending the post-2024 Supreme Court ruling on its regional placement.
    "BARMM": ("Bangsamoro (BARMM)", ["Basilan", "Lanao del Sur", "Maguindanao del Norte", "Maguindanao del Sur", "Sulu", "Tawi-Tawi"]),
}

_ROMAN = {"I": "1", "II": "2", "III": "3", "IV-A": "4a", "IV-B": "4b", "V": "5", "VI": "6", "VII": "7",
          "VIII": "8", "IX": "9", "X": "10", "XI": "11", "XII": "12", "XIII": "13"}

PROVINCE_TO_REGION = {p: code for code, (_, provs) in REGIONS.items() for p in provs}


def norm(s: str | None) -> str:
    """Lowercase, strip accents (Parañaque -> paranaque) and punctuation."""
    if not s:
        return ""
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()


TOWNS: dict[str, list[str]] = json.loads((Path(__file__).parent / "data" / "ph_towns.json").read_text(encoding="utf-8"))


def town_key(s: str | None) -> str:
    """Compares town names written different ways: "City of Calamba", "Calamba City" and "Calamba" are one place."""
    k = norm(s)
    k = re.sub(r"^(city|municipality|town) of ", "", k)
    k = re.sub(r" (city|municipality)$", "", k)
    return re.sub(r"^sta ", "santa ", re.sub(r"^sto ", "santo ", k))


def _region_aliases() -> dict[str, str]:
    out: dict[str, str] = {}
    for code, (name, _) in REGIONS.items():
        out[norm(code)] = code
        out[norm(name)] = code
        if code in _ROMAN:
            n = _ROMAN[code]
            for a in (f"region {code}", f"region {n}", f"region {n[:-1]}-{n[-1]}" if n[-1] in "ab" else ""):
                if a:
                    out[norm(a)] = code
    out["metro manila"] = "NCR"
    out["bangsamoro"] = "BARMM"
    out["armm"] = "BARMM"
    return out


REGION_ALIASES = _region_aliases()
_PROVINCES_NORM = {norm(p): p for p in PROVINCE_TO_REGION}
_PROVINCES_NORM["mt province"] = "Mountain Province"
_PROVINCES_NORM["compostela valley"] = "Davao de Oro"
_PROVINCES_NORM["ncr"] = "Metro Manila"
# NCR cities resolve to Metro Manila ("Quezon City" must not match Quezon province).
for _c in ("Manila", "Quezon City", "Caloocan", "Las Pinas", "Makati", "Malabon", "Mandaluyong", "Marikina",
           "Muntinlupa", "Navotas", "Paranaque", "Pasay", "Pasig", "San Juan City", "Taguig", "Valenzuela", "Pateros"):
    _PROVINCES_NORM[norm(_c)] = "Metro Manila"


def canonical_region(text: str | None) -> str | None:
    return REGION_ALIASES.get(norm(text))


def canonical_province(text: str | None) -> str | None:
    return _PROVINCES_NORM.get(norm(text))


def region_of(province: str | None) -> str | None:
    p = canonical_province(province)
    return PROVINCE_TO_REGION.get(p) if p else None


def find_provinces(text: str) -> list[str]:
    """All province names mentioned in free text (word-boundary match, longest names first)."""
    t = f" {norm(text)} "
    found: list[str] = []
    for key in sorted(_PROVINCES_NORM, key=len, reverse=True):
        if len(key) > 3 and f" {key} " in t:
            p = _PROVINCES_NORM[key]
            if p not in found:
                found.append(p)
            t = t.replace(f" {key} ", " ")
    return found


def find_regions(text: str) -> list[str]:
    t = f" {norm(text)} "
    found = []
    for alias, code in sorted(REGION_ALIASES.items(), key=lambda kv: -len(kv[0])):
        # Bare roman numerals ("i", "v", "x") are too ambiguous in prose; require "region ..." forms.
        if len(alias) > 4 and f" {alias} " in t and code not in found:
            found.append(code)
    return found


_PROV_GOV = re.compile(r"\b(provincial government|province of|panlalawigan|lalawigan|governor s|governors|governor|gobernador|capitol|kapitolyo)\b")
_TOWN_GOV = re.compile(r"\b(municipality of|municipal government|municipal mayor|city government|city mayor|city of|pamahalaang bayan|"
                       r"pamahalaang lungsod|bayan ng|lungsod ng|mayor s|mayors|mayor|alkalde|local government)\b")


def canonical_lgu(name: str | None) -> str | None:
    """One name for a local government written many ways ("Province of Laguna", "Pamahalaang Panlalawigan ng Laguna",
    "Governor's Office - Laguna"), so its posts merge into one program. None when the name isn't a local government."""
    n = norm(name)
    provs = list(dict.fromkeys(find_provinces(name or "")))
    if _TOWN_GOV.search(n):
        # longest town name first, so "San Jose del Monte" wins over "San Jose"
        pool = [(t, p) for p in (provs or TOWNS) for t in TOWNS.get(p, [])]
        hits = {(t, p) for t, p in sorted(pool, key=lambda x: -len(town_key(x[0])))
                if re.search(rf"\b{re.escape(town_key(t))}\b", re.sub(r"\b(city|municipality) of\b", "", n))}
        best = max((len(town_key(t)) for t, _ in hits), default=0)
        hits = {h for h in hits if len(town_key(h[0])) == best}
        if len(hits) == 1:
            (t, p), = hits
            return f"Local Government of {t}, {p}"
    if _PROV_GOV.search(n) and len(provs) == 1:
        return f"Provincial Government of {provs[0]}"
    return None

