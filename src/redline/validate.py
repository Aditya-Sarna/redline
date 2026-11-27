"""Pack validation: structure (errors) and lint (warnings).

Errors make a pack unusable. Warnings point at things a playtest should look at:
reading level, card text that will not fit, balance outliers, sensitive words.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

import textstat

from .packs import Deck, PackError, card_text, load_pack
from .schema import Card, Effect

MAX_TEXT = 200          # characters of rules text that fit a 63x88 mm card at 7.5 pt
MAX_GRADE = 8.0         # Flesch-Kincaid grade for rules text (target readers: age 13+)
KNOWN_POWERS = {"rush_bonus", "media_bonus", "cancel_event", "draw_two_keep_one", "protect_bonus", "none"}
KNOWN_GOALS = {"most_progress_round3", "news_never_overflows", "redline_low", "four_kinds", "few_overflows", "few_systems_overflow", "none"}
# value = progress - 0.75 * risk_added + 1.5 * risk_removed   (see docs/design-notes.md)
BANDS = {"build": (0.8, 1.6), "rush": (1.4, 2.6), "protect": (2.0, 4.6), "joint": (2.5, 9.0)}
SENSITIVE = re.compile(r"\b(kill|dead|death|suicide|bomb|terror|war|weapon|blood|rape|murder)\w*\b", re.I)


@dataclass
class Report:
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.errors


def _systems_in(effects: list[Effect]) -> list[str]:
    out: list[str] = []
    for e in effects:
        for arg in (e.risk, e.remove_risk):
            if arg is not None:
                out += arg.system if isinstance(arg.system, list) else [arg.system]
        if e.if_ is not None and e.if_.system:
            out.append(e.if_.system)
        for sub in (e.then or []) + (e.else_ or []) + (e.offer.then if e.offer else []):
            out += _systems_in([sub])
    return out


def value_score(c: Card) -> float:
    prog = risk = removed = 0.0
    for e in c.effects:
        if e.progress is not None:
            prog += e.progress
        if e.risk is not None:
            risk += e.risk.n
        if e.remove_risk is not None:
            # targeted removal is worth a bit less than free choice
            w = 1.0 if e.remove_risk.system in ("any", "most_risk") else 0.85
            removed += e.remove_risk.n * w
        if e.remove_all is not None:
            removed += e.remove_all.n * (7 if e.remove_all.ring_only else 8) * 0.5
        if e.redline is not None:
            removed += -e.redline * 2.5
        if e.draw is not None:
            prog += 0.5 * e.draw
    return prog - 0.75 * risk + 1.5 * removed


def _version_tuple(v: str) -> tuple[int, ...]:
    return tuple(int(x) for x in v.split("."))


def validate(paths: list[str]) -> tuple[Report, Deck | None]:
    rep = Report()
    packs = []
    for p in paths:
        try:
            packs.append(load_pack(p))
        except PackError as exc:
            rep.errors.append(str(exc))
    if rep.errors:
        return rep, None
    if not any(p.pack == "core" for p in packs):
        packs.insert(0, load_pack("core"))
    by_id = {p.pack: p for p in packs}
    seen: dict[str, str] = {}
    for p in packs:
        if p.requires:
            m = re.match(r"^([a-z0-9-]+)\s*>=\s*(\d+\.\d+(?:\.\d+)?)$", p.requires)
            if not m:
                rep.errors.append(f"{p.pack}: 'requires' must look like 'core>=1.0'")
            else:
                dep, ver = m.group(1), m.group(2)
                if ver.count(".") == 1:
                    ver += ".0"
                if dep not in by_id:
                    rep.errors.append(f"{p.pack}: requires pack {dep!r}, which is not loaded")
                elif _version_tuple(by_id[dep].version) < _version_tuple(ver):
                    rep.errors.append(f"{p.pack}: requires {dep}>={ver}, found {by_id[dep].version}")
        for c in p.cards:
            if c.id in seen:
                rep.errors.append(f"card id {c.id!r} is in both {seen[c.id]} and {p.pack}")
            seen[c.id] = p.pack
    deck = Deck(packs)
    systems = deck.systems

    for sid, s in systems.items():
        for link in s.system.links:
            if link not in systems:
                rep.errors.append(f"system {sid}: links to unknown system {link!r}")
            elif sid not in systems[link].system.links:
                rep.errors.append(f"system {sid}: link to {link} is not mutual")
    if len([s for s in systems.values() if s.system.hub]) > 1:
        rep.errors.append("only one hub system is supported")

    for p in packs:
        for c in p.cards:
            where = f"{p.pack}/{c.id}"
            for s in _systems_in(c.effects):
                if s not in systems and s not in ("any", "most_risk"):
                    rep.errors.append(f"{where}: unknown system {s!r}")
            if c.actor:
                if c.actor.power not in KNOWN_POWERS:
                    rep.errors.append(f"{where}: unknown actor power {c.actor.power!r}; known: {sorted(KNOWN_POWERS)}")
                if c.actor.goal not in KNOWN_GOALS:
                    rep.errors.append(f"{where}: unknown actor goal {c.actor.goal!r}; known: {sorted(KNOWN_GOALS)}")
            text = card_text(c, deck)
            if len(text) > MAX_TEXT:
                rep.warnings.append(f"{where}: rules text is {len(text)} characters; over {MAX_TEXT} may not fit the card")
            if c.type in ("action", "event") and len(text.split()) >= 8:
                grade = textstat.flesch_kincaid_grade(text)
                if grade > MAX_GRADE:
                    rep.warnings.append(f"{where}: reading level grade {grade:.1f} (target <= {MAX_GRADE:.0f})")
            for fld in (c.title, c.flavor or "", c.question or "", text):
                m = SENSITIVE.search(fld)
                if m:
                    rep.warnings.append(f"{where}: contains {m.group(0)!r}; add a facilitator_note or reword for younger players")
                    break
            if c.type == "action" and c.kind:
                v = value_score(c)
                lo, hi = BANDS[c.kind]
                if not lo <= v <= hi:
                    rep.warnings.append(f"{where}: balance value {v:.2f} outside the {c.kind} band [{lo}, {hi}]")
    return rep, deck
