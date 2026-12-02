"""Dump every card (with its generated rules text) as JSON for the website's card gallery."""
import json
import sys

from redline.packs import card_text, load_deck

deck = load_deck(["core", "information-integrity"])
out = []
for p in deck.packs:
    for c in p.cards:
        d = {"pack": p.name, "pack_id": p.pack, "id": c.id, "type": c.type, "kind": c.kind, "title": c.title,
             "text": card_text(c, deck), "flavor": c.flavor, "question": c.question}
        if c.type == "actor":
            d.update(power_text=c.actor.power_text, goal_text=c.actor.goal_text, goal_bonus=c.actor.goal_bonus)
        if c.type == "system":
            d.update(capacity=c.system.capacity, reset_to=c.system.reset_to, hub=c.system.hub)
        out.append(d)
json.dump(out, sys.stdout, ensure_ascii=False)
