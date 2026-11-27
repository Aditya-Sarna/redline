"""Dump every card (with its generated rules text) as JSON for the website's card gallery."""
import json
import sys

from redline.packs import card_text, load_deck

deck = load_deck(["core", "information-integrity"])
out = []
for p in deck.packs:
    for c in p.cards:
        out.append({"pack": p.name, "pack_id": p.pack, "id": c.id, "type": c.type, "kind": c.kind, "title": c.title,
                    "text": card_text(c, deck), "flavor": c.flavor, "question": c.question})
json.dump(out, sys.stdout, ensure_ascii=False)
