"""Built-in answer writer for the assistant: no outside AI. The question-type model picks what the student asked
about; the answer is assembled only from the records' own fields, each cited as [#id] like the AI answers."""
from __future__ import annotations

from datetime import date

from ..ml import question_intent
from ..models import MatchResult, Scholarship, StudentMatch, User
from .pipeline import confirmed_apply_url

RESULT = {MatchResult.QUALIFIED: "you meet every listed requirement", MatchResult.LIKELY_QUALIFIED: "likely qualified",
          MatchResult.NEEDS_MORE_INFORMATION: "we need more of your profile to check",
          MatchResult.UNVERIFIED_REQUIREMENTS: "some requirements still need checking",
          MatchResult.NOT_QUALIFIED: "you don't meet a requirement"}
TIER = {MatchResult.QUALIFIED: 0, MatchResult.LIKELY_QUALIFIED: 1, MatchResult.UNVERIFIED_REQUIREMENTS: 2,
        MatchResult.NEEDS_MORE_INFORMATION: 3, MatchResult.NOT_QUALIFIED: 4}
FOLLOW = {
    "deadline": ["What documents do I need?", "How do I apply?"],
    "requirements": ["How do I apply?", "When is the deadline?"],
    "eligibility": ["What documents do I need?", "Which scholarships fit me?"],
    "benefits": ["Am I qualified?", "When is the deadline?"],
    "how_to_apply": ["What documents do I need?", "When is the deadline?"],
    "fit": ["Which of these close this month?", "What documents do I need?"],
    "general": ["Which scholarships fit me?", "Which of these close this month?"],
}
MAX_DETAIL = 3  # detailed answers (documents, rules, steps) cover the top few records; lists cover all


def _ref(s: Scholarship) -> str:
    return f"**{s.title}** [#{s.id}]"


def _bullets(items: list[str], limit: int = 8) -> str:
    more = f"\n- …and {len(items) - limit} more on the program page" if len(items) > limit else ""
    return "\n".join(f"- {x}" for x in items[:limit]) + more


def _deadline(s: Scholarship, today: date) -> tuple[date, str]:
    p = s.current_period
    if p and p.closes_on:
        days = (p.closes_on - today).days
        when = "closes today" if days == 0 else f"closed {p.closes_on:%b %d, %Y}" if days < 0 else \
            f"closes {p.closes_on:%b %d, %Y} ({days} day{'s' * (days != 1)} left)"
        return p.closes_on, when
    if p and p.opens_on and p.opens_on > today:
        return date.max, f"opens {p.opens_on:%b %d, %Y}; closing date not announced"
    return date.max, "deadline not announced"


def compose(question: str, hits: list[Scholarship], matches: dict[int, StudentMatch], user: User | None,
            today: date | None = None) -> tuple[str, list[str], str]:
    """(markdown answer, follow-up questions, intent)."""
    intent, _ = question_intent.predict(question)
    today = today or date.today()
    if not hits:
        return "I couldn't find scholarship records matching that question yet. Try a program name, course or province.", \
            ["What scholarships are open right now?"], intent
    top = hits[:MAX_DETAIL]
    out: list[str] = []
    if intent == "deadline":
        rows = sorted(((_deadline(s, today), s) for s in hits), key=lambda r: r[0][0])  # ties keep search order
        out = [f"- {_ref(s)}: {when}" for (_, when), s in rows]
        if all(d == date.max for (d, _), _ in rows):
            out.append("\nNone of these announcements gives a closing date. Check the program page before you plan around one.")
    elif intent == "requirements":
        for s in top:
            docs = [r.name for r in s.requirements]
            out.append(f"{_ref(s)}\n\n" + (_bullets(docs) if docs else "- The announcement doesn't list documents; check the program page."))
    elif intent == "eligibility":
        for s in top:
            m = matches.get(s.id)
            line = f"{_ref(s)}: " + (f"**{RESULT[m.result]}**. {m.details.get('summary', '')}" if m else "who can apply:") + "\n"
            rules = [c.description for c in s.criteria]
            out.append(line + ("\n" + _bullets(rules, 6) if rules else "\n- No eligibility rules were published."))
        if not user or not user.profile:
            out.append("\nComplete your profile so I can check each rule against your details.")
    elif intent == "benefits":
        for s in top:
            b = [x.description for x in s.benefits]
            out.append(f"{_ref(s)}\n\n" + (_bullets(b) if b else "- The announcement doesn't say what scholars receive."))
    elif intent == "how_to_apply":
        for s in top:
            steps = (s.application_instructions or "").strip()
            link, apply_url = s.announcement_url, confirmed_apply_url(s)
            more = f"\n- Apply here: {apply_url}" if apply_url else f"\n- Read more: {link}" if link else ""
            body = (steps[:500] + ("…" if len(steps) > 500 else "")) if steps else "The announcement doesn't describe the steps."
            out.append(f"{_ref(s)}\n\n- {body}" + more)
    elif intent == "fit" and matches:
        ranked = sorted(hits, key=lambda s: TIER.get(matches[s.id].result, 5) if s.id in matches else 5)
        out = [f"- {_ref(s)}: " + (f"**{RESULT[m.result]}**" if (m := matches.get(s.id)) else "not checked yet") for s in ranked]
    else:
        if intent == "fit":
            out.append("Complete your profile and I can rank these by how well you fit. For now, the closest records:\n")
        for s in hits:
            m = matches.get(s.id)
            out.append(f"- {_ref(s)}: {s.status.value.replace('_', ' ').lower()}, {_deadline(s, today)[1]}."
                       + (f" You: **{RESULT[m.result]}**." if m else ""))
    if any(s.verification_status.value != "VERIFIED" for s in hits):
        out.append("\nSome of these haven't been checked by our team yet. Confirm details on the provider's page.")
    return "\n\n".join(out) if intent in ("requirements", "eligibility", "benefits", "how_to_apply") else "\n".join(out), \
        FOLLOW[intent], intent
