"""The pack format.

A pack is one YAML file. Card effects use a small closed set of verbs, so the
validator, the reference engine and the card renderer all read the same data:
rules text printed on a card is generated from its effects and cannot drift from
what the engine does.

Effect verbs
------------
``progress: N``                       the acting player gains N Progress (may be negative)
``risk: {system: S, n: N}``           add N Risk to a System
``remove_risk: {system: S, n: N}``    remove up to N Risk from a System
``risk_all: {n: N, only_if_risk: bool, ring_only: bool}``   add N Risk to many Systems
``remove_all: {n: N, ring_only: bool}``                      remove N Risk from many Systems
``redline: N``                        move the Redline marker (negative = down)
``draw: N``                           the acting player draws N cards
``each_draw: N``                      every player draws N cards
``leader_progress: N``                the player with most Progress gains N
``offer: {discard_kind: K, then: [effects]}``   each player may discard a K card to trigger ``then``
``if: {cond}, then: [effects], else: [effects]``

System selector ``S``: a system id, ``any`` (acting player chooses), a list of ids
(choose one of them), or ``most_risk``.
Conditions: ``{system: id, risk_at_least: n}`` or ``{redline_at_least: n}``.
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

CardType = Literal["actor", "system", "action", "event", "reference"]
ActionKind = Literal["build", "rush", "protect", "joint"]
SELECTOR_SPECIAL = {"any", "most_risk"}


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class RiskArg(Strict):
    system: str | list[str]
    n: Annotated[int, Field(ge=1, le=4)]


class RiskAllArg(Strict):
    n: Annotated[int, Field(ge=1, le=2)] = 1
    only_if_risk: bool = False
    ring_only: bool = False


class RemoveAllArg(Strict):
    n: Annotated[int, Field(ge=1, le=2)] = 1
    ring_only: bool = False


class Cond(Strict):
    system: str | None = None
    risk_at_least: int | None = None
    redline_at_least: int | None = None

    @model_validator(mode="after")
    def one_kind(self) -> Cond:
        sys_cond = self.system is not None and self.risk_at_least is not None
        red_cond = self.redline_at_least is not None
        if sys_cond == red_cond:
            raise ValueError("condition needs either {system, risk_at_least} or {redline_at_least}")
        return self


class Effect(Strict):
    """Exactly one verb per effect."""

    progress: int | None = None
    risk: RiskArg | None = None
    remove_risk: RiskArg | None = None
    risk_all: RiskAllArg | None = None
    remove_all: RemoveAllArg | None = None
    redline: int | None = None
    draw: Annotated[int, Field(ge=1, le=3)] | None = None
    each_draw: Annotated[int, Field(ge=1, le=2)] | None = None
    leader_progress: int | None = None
    offer: Offer | None = None
    if_: Cond | None = Field(default=None, alias="if")
    then: list[Effect] | None = None
    else_: list[Effect] | None = Field(default=None, alias="else")

    model_config = ConfigDict(extra="forbid", populate_by_name=True)

    @model_validator(mode="after")
    def exactly_one(self) -> Effect:
        verbs = [k for k in ("progress", "risk", "remove_risk", "risk_all", "remove_all", "redline",
                             "draw", "each_draw", "leader_progress", "offer", "if_")
                 if getattr(self, k) is not None]
        if len(verbs) != 1:
            raise ValueError(f"each effect needs exactly one verb, got {verbs or 'none'}")
        if self.if_ is None and (self.then or self.else_):
            raise ValueError("'then'/'else' only allowed with 'if'")
        if self.if_ is not None and not self.then:
            raise ValueError("'if' needs 'then'")
        return self

    @property
    def verb(self) -> str:
        for k in ("progress", "risk", "remove_risk", "risk_all", "remove_all", "redline",
                  "draw", "each_draw", "leader_progress", "offer", "if_"):
            if getattr(self, k) is not None:
                return k.rstrip("_")
        raise AssertionError


class Offer(Strict):
    discard_kind: ActionKind
    then: list[Effect]


class SystemSpec(Strict):
    capacity: Annotated[int, Field(ge=2, le=8)]
    links: list[str]
    hub: bool = False
    reset: Annotated[int, Field(ge=0, le=7)] | None = None  # Risk left after an overflow; default capacity // 2

    @property
    def reset_to(self) -> int:
        return self.capacity // 2 if self.reset is None else self.reset

    @model_validator(mode="after")
    def reset_below_capacity(self) -> SystemSpec:
        if self.reset is not None and self.reset >= self.capacity:
            raise ValueError("reset must be lower than capacity")
        return self


class ActorSpec(Strict):
    power: str  # engine hook id
    power_text: str
    goal: str  # engine hook id
    goal_text: str
    goal_bonus: int = 3


class Card(Strict):
    id: Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9_-]{1,48}$")]
    type: CardType
    title: Annotated[str, Field(min_length=2, max_length=32)]
    kind: ActionKind | None = None
    helpers: Literal["some", "all"] | None = None  # joint cards
    question: Annotated[str, Field(max_length=90)] | None = None  # events: "what could go wrong?"
    flavor: Annotated[str, Field(max_length=120)] | None = None
    text: Annotated[str, Field(max_length=260)] | None = None  # reference cards / extra rules note
    effects: list[Effect] = Field(default_factory=list)
    system: SystemSpec | None = None
    actor: ActorSpec | None = None
    tags: list[str] = Field(default_factory=list)
    facilitator_note: str | None = None

    @model_validator(mode="after")
    def shape(self) -> Card:
        t = self.type
        if t == "action":
            if self.kind is None:
                raise ValueError("action cards need 'kind'")
            if not self.effects:
                raise ValueError("action cards need effects")
            if self.kind == "joint" and self.helpers is None:
                raise ValueError("joint cards need 'helpers: some|all'")
        elif self.kind is not None or self.helpers is not None:
            raise ValueError("'kind'/'helpers' are only for action cards")
        if t == "event" and not self.effects:
            raise ValueError("event cards need effects")
        if t == "event" and not self.question:
            raise ValueError("event cards need a 'question' (What could go wrong?)")
        if t == "system" and self.system is None:
            raise ValueError("system cards need a 'system' block")
        if t == "actor" and self.actor is None:
            raise ValueError("actor cards need an 'actor' block")
        if t == "reference" and not self.text:
            raise ValueError("reference cards need 'text'")
        if t in ("system", "actor", "reference") and self.effects:
            raise ValueError(f"{t} cards cannot have effects")
        return self


class Pack(Strict):
    pack: Annotated[str, Field(pattern=r"^[a-z0-9][a-z0-9-]{1,40}$")]
    name: str
    version: str
    requires: str | None = None  # e.g. "core>=1.0"
    description: str = ""
    license: str = "CC-BY-SA-4.0"
    authors: list[str] = Field(default_factory=list)
    cards: list[Card]

    @field_validator("version")
    @classmethod
    def semver(cls, v: str) -> str:
        parts = v.split(".")
        if len(parts) != 3 or not all(p.isdigit() for p in parts):
            raise ValueError("version must be MAJOR.MINOR.PATCH")
        return v


Effect.model_rebuild()
Offer.model_rebuild()


def json_schema() -> dict[str, Any]:
    return Pack.model_json_schema(by_alias=True)
