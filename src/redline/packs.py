"""Loading packs and turning effects into printed rules text."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import yaml
from pydantic import ValidationError

from .schema import Card, Effect, Pack

_HERE = Path(__file__).resolve().parent
# Installed wheel: data ships inside the package. Source checkout: use the repository folders.
PACKS_DIR = _HERE / "_data" / "packs" if (_HERE / "_data" / "packs").is_dir() else _HERE.parent.parent / "packs"


class PackError(Exception):
    pass


def find_pack_file(path: str | Path) -> Path:
    p = Path(path)
    if p.is_dir():
        p = p / "pack.yaml"
    if not p.is_file():
        # allow a bare pack id from the bundled packs dir
        cand = PACKS_DIR / str(path) / "pack.yaml"
        if cand.is_file():
            return cand
        raise PackError(f"no pack.yaml at {path}")
    return p


def load_pack(path: str | Path) -> Pack:
    f = find_pack_file(path)
    try:
        data = yaml.safe_load(f.read_text(encoding="utf-8"))
    except yaml.YAMLError as exc:
        raise PackError(f"{f}: invalid YAML: {exc}") from None
    try:
        return Pack.model_validate(data)
    except ValidationError as exc:
        raise PackError(format_validation_error(f, data, exc)) from None


def format_validation_error(f: Path, data: object, exc: ValidationError) -> str:
    lines = [f"{f}: {exc.error_count()} problem(s)"]
    for err in exc.errors():
        loc = list(err["loc"])
        where = ".".join(str(x) for x in loc)
        if len(loc) >= 2 and loc[0] == "cards" and isinstance(loc[1], int) and isinstance(data, dict):
            try:
                cid = data["cards"][loc[1]].get("id", f"#{loc[1]}")
                where = f"card {cid}: " + ".".join(str(x) for x in loc[2:])
            except (IndexError, AttributeError, KeyError):
                pass
        lines.append(f"  - {where}: {err['msg']}")
    return "\n".join(lines)


@dataclass
class Deck:
    """All loaded packs merged into one game's worth of cards."""

    packs: list[Pack]
    cards: dict[str, Card] = field(default_factory=dict)

    def __post_init__(self) -> None:
        for p in self.packs:
            for c in p.cards:
                self.cards[c.id] = c

    def of(self, type_: str) -> list[Card]:
        return [c for c in self.cards.values() if c.type == type_]

    @property
    def systems(self) -> dict[str, Card]:
        return {c.id: c for c in self.of("system")}

    def system_name(self, sid: str) -> str:
        c = self.cards.get(sid)
        return c.title if c else sid


def load_deck(paths: list[str | Path] | None = None) -> Deck:
    paths = paths or ["core"]
    packs = [load_pack(p) for p in paths]
    if not any(p.pack == "core" for p in packs):
        packs.insert(0, load_pack("core"))
    return Deck(packs)


# ------------------------------------------------------------------- rules text
def _sel(sel: str | list[str], deck: Deck | None, verb: str = "to") -> str:
    name = (lambda s: deck.system_name(s)) if deck else (lambda s: s.replace("_", " ").title())
    if sel == "any":
        return f"{verb} any System"
    if sel == "most_risk":
        return f"{verb} the System with the most Risk"
    if isinstance(sel, list):
        names = [name(s) for s in sel]
        joined = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " or " + names[-1]
        return f"{verb} {joined}"
    return f"{verb} {name(sel)}"


def effect_text(e: Effect, deck: Deck | None = None) -> str:
    v = e.verb
    if v == "progress":
        return f"+{e.progress} Progress." if e.progress >= 0 else f"Lose {-e.progress} Progress."
    if v == "risk":
        return f"Add {e.risk.n} Risk {_sel(e.risk.system, deck, 'to')}."
    if v == "remove_risk":
        return f"Remove {e.remove_risk.n} Risk {_sel(e.remove_risk.system, deck, 'from')}."
    if v == "risk_all":
        a = e.risk_all
        scope = "ring System" if a.ring_only else "System"
        cond = " that already has Risk" if a.only_if_risk else ""
        return f"Add {a.n} Risk to every {scope}{cond}."
    if v == "remove_all":
        a = e.remove_all
        return f"Remove {a.n} Risk from every {'ring System' if a.ring_only else 'System'}."
    if v == "redline":
        return f"Move the Redline marker {'up' if e.redline > 0 else 'down'} {abs(e.redline)}."
    if v == "draw":
        return f"Draw {e.draw}."
    if v == "each_draw":
        return f"Each player draws {e.each_draw}."
    if v == "leader_progress":
        n = e.leader_progress
        return f"The player with the most Progress {'gains' if n >= 0 else 'loses'} {abs(n)}."
    if v == "offer":
        then = " ".join(effect_text(x, deck) for x in e.offer.then)
        return f"Each player may discard a {e.offer.discard_kind.title()} card to: {then}"
    if v == "if":
        c = e.if_
        if c.redline_at_least is not None:
            head = f"If the Redline marker is at {c.redline_at_least} or more:"
        else:
            nm = deck.system_name(c.system) if deck else c.system
            head = f"If {nm} has {c.risk_at_least} or more Risk:"
        out = head + " " + " ".join(effect_text(x, deck) for x in e.then)
        if e.else_:
            out += " Otherwise: " + " ".join(effect_text(x, deck) for x in e.else_)
        return out
    raise AssertionError(v)


def card_text(c: Card, deck: Deck | None = None) -> str:
    if c.type == "actor":
        return f"Power: {c.actor.power_text} Goal (+{c.actor.goal_bonus}): {c.actor.goal_text}"
    if c.type == "system":
        links = ", ".join((deck.system_name(x) if deck else x) for x in c.system.links)
        hub = "Hub. " if c.system.hub else ""
        return f"{hub}Capacity {c.system.capacity}. After an overflow, reset to {c.system.reset_to}. Linked to: {links}."
    if c.type == "reference":
        return c.text or ""
    body = " ".join(effect_text(e, deck) for e in c.effects)
    if c.kind == "joint":
        need = "every other player" if c.helpers == "all" else "1 helper (3 players) or 2 helpers (4-5 players)"
        body = f"Joint: needs {need}. If enough help: {body} Each helper gains 1 Progress."
    if c.text:
        body += " " + c.text
    return body
