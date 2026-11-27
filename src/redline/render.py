"""Print-and-play PDF rendering (ReportLab, no system dependencies).

* Cards: 63 x 88 mm (standard poker size), 9 per page with crop marks, A4 or Letter,
  colour or ink-saver (outline only, greyscale-safe: every type has an icon letter
  and a word label, never colour alone).
* Documents: a small Markdown subset (headings, paragraphs, bullets, numbered lists,
  bold/italic, simple pipe tables) for the rules sheet and guides.
"""

from __future__ import annotations

import re
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4, LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    KeepTogether,
    ListFlowable,
    ListItem,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from .packs import Deck, card_text
from .schema import Card

CARD_W, CARD_H = 63 * mm, 88 * mm
PAGES = {"a4": A4, "letter": LETTER}

TYPE_STYLE = {  # colour, icon letter, label
    "actor": (colors.HexColor("#5B4B8A"), "A", "ACTOR"),
    "system": (colors.HexColor("#2F6F8F"), "S", "SYSTEM"),
    "action": (colors.HexColor("#3D7A3D"), "!", "ACTION"),
    "event": (colors.HexColor("#B5452B"), "?", "EVENT"),
    "reference": (colors.HexColor("#6B6B6B"), "i", "REFERENCE"),
}
KIND_STYLE = {"build": "BUILD", "rush": "RUSH", "protect": "PROTECT", "joint": "JOINT"}


def _esc(s: str) -> str:
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _para(c: canvas.Canvas, text: str, x: float, y_top: float, w: float, style: ParagraphStyle) -> float:
    p = Paragraph(text, style)
    _, h = p.wrap(w, 1000)
    p.drawOn(c, x, y_top - h)
    return h


def _styles(ink_saver: bool) -> dict[str, ParagraphStyle]:
    ink = colors.black
    return {
        "title": ParagraphStyle("t", fontName="Helvetica-Bold", fontSize=11, leading=13, textColor=ink),
        "body": ParagraphStyle("b", fontName="Helvetica", fontSize=9, leading=11.5, textColor=ink, spaceAfter=3),
        "q": ParagraphStyle("q", fontName="Helvetica-BoldOblique", fontSize=8.5, leading=10.5, textColor=ink),
        "flavor": ParagraphStyle("f", fontName="Helvetica-Oblique", fontSize=7, leading=8.6,
                                 textColor=colors.HexColor("#444444")),
        "small": ParagraphStyle("s", fontName="Helvetica", fontSize=5.5, leading=6.5,
                                textColor=colors.HexColor("#666666")),
    }


def draw_card(c: canvas.Canvas, card: Card, deck: Deck, x: float, y: float, pack_id: str,
              ink_saver: bool = False) -> None:
    st = _styles(ink_saver)
    col, icon, label = TYPE_STYLE[card.type]
    pad = 4 * mm
    c.saveState()
    c.setLineWidth(0.8)
    c.setStrokeColor(colors.black if ink_saver else col)
    c.roundRect(x + 1.5 * mm, y + 1.5 * mm, CARD_W - 3 * mm, CARD_H - 3 * mm, 3 * mm)
    # header band
    band_h = 7 * mm
    by = y + CARD_H - 1.5 * mm - band_h
    if ink_saver:
        c.setFillColor(colors.white)
        c.rect(x + 1.5 * mm, by, CARD_W - 3 * mm, band_h, stroke=1, fill=0)
        c.setFillColor(colors.black)
    else:
        c.setFillColor(col)
        c.roundRect(x + 1.5 * mm, by, CARD_W - 3 * mm, band_h, 3 * mm, stroke=0, fill=1)
        c.rect(x + 1.5 * mm, by, CARD_W - 3 * mm, band_h / 2, stroke=0, fill=1)
        c.setFillColor(colors.white)
    # icon circle + label
    cx, cy = x + pad + 2.5 * mm, by + band_h / 2
    c.circle(cx, cy, 2.4 * mm, stroke=1 if ink_saver else 0, fill=0 if ink_saver else 0)
    c.setFont("Helvetica-Bold", 9)
    c.drawCentredString(cx, cy - 3, icon)
    kind = KIND_STYLE.get(card.kind or "", "")
    c.setFont("Helvetica-Bold", 7)
    c.drawString(cx + 4 * mm, cy - 2.5, label + (f"  ·  {kind}" if kind else ""))
    c.restoreState()

    inner_w = CARD_W - 2 * pad
    top = by - 2.5 * mm
    top -= _para(c, _esc(card.title), x + pad, top, inner_w, st["title"]) + 1.5 * mm
    if card.question:
        top -= _para(c, _esc(card.question), x + pad, top, inner_w, st["q"]) + 1.5 * mm
    if card.type == "system":
        top = _draw_system_track(c, card, x + pad, top, inner_w)
    text = card_text(card, deck)
    if card.type == "actor":
        chunks = [f"<b>Power:</b> {_esc(card.actor.power_text)}",
                  f"<b>Goal (+{card.actor.goal_bonus}):</b> {_esc(card.actor.goal_text)}"]
    else:
        chunks = [re.sub(r"(Joint:|Otherwise:|If [^:]+:)", r"<b>\1</b>", _esc(text))]
    for chunk in chunks:
        top -= _para(c, chunk, x + pad, top, inner_w, st["body"]) + 1.5 * mm
    if card.flavor:
        fh = Paragraph(_esc(card.flavor), st["flavor"]).wrap(inner_w, 1000)[1]
        _para(c, _esc(card.flavor), x + pad, y + 7 * mm + fh, inner_w, st["flavor"])
    c.setFont("Helvetica", 5.5)
    c.setFillColor(colors.HexColor("#777777"))
    c.drawString(x + pad, y + 3.6 * mm, f"Redline · {pack_id}")
    c.drawRightString(x + CARD_W - pad, y + 3.6 * mm, "CC BY-SA 4.0")


def _draw_system_track(c: canvas.Canvas, card: Card, x: float, top: float, w: float) -> float:
    cap = card.system.capacity
    r = 2.6 * mm
    gap = 1.4 * mm
    per_row = max(1, int((w + gap) // (2 * r + gap)))
    rows = (cap + per_row - 1) // per_row
    for i in range(cap):
        row, col = divmod(i, per_row)
        cx = x + r + col * (2 * r + gap)
        cy = top - r - row * (2 * r + gap)
        c.setLineWidth(0.8)
        c.setStrokeColor(colors.black)
        c.circle(cx, cy, r, stroke=1, fill=0)
        if i + 1 == card.system.reset_to:
            c.setFont("Helvetica-Bold", 6)
            c.drawCentredString(cx, cy - 2, "R")
    return top - rows * (2 * r + gap) - 1 * mm


def _crop_marks(c: canvas.Canvas, x0: float, y0: float, cols: int, rows: int) -> None:
    c.setLineWidth(0.3)
    c.setStrokeColor(colors.HexColor("#999999"))
    L = 3 * mm
    for i in range(cols + 1):
        xx = x0 + i * CARD_W
        c.line(xx, y0 - L - 1 * mm, xx, y0 - 1 * mm)
        c.line(xx, y0 + rows * CARD_H + 1 * mm, xx, y0 + rows * CARD_H + L + 1 * mm)
    for j in range(rows + 1):
        yy = y0 + j * CARD_H
        c.line(x0 - L - 1 * mm, yy, x0 - 1 * mm, yy)
        c.line(x0 + cols * CARD_W + 1 * mm, yy, x0 + cols * CARD_W + L + 1 * mm, yy)


def render_cards(deck: Deck, out: Path, page: str = "a4", ink_saver: bool = False,
                 pack_ids: list[str] | None = None) -> int:
    size = PAGES[page]
    c = canvas.Canvas(str(out), pagesize=size)
    c.setTitle("Redline - print-and-play cards" + (" (ink saver)" if ink_saver else ""))
    c.setAuthor("Redline contributors")
    cols, rows = 3, 3
    x0 = (size[0] - cols * CARD_W) / 2
    y0 = (size[1] - rows * CARD_H) / 2
    items = [(p.pack, card) for p in deck.packs if not pack_ids or p.pack in pack_ids for card in p.cards]
    for i, (pid, card) in enumerate(items):
        slot = i % (cols * rows)
        if slot == 0 and i:
            c.showPage()
        if slot == 0:
            _crop_marks(c, x0, y0, cols, rows)
        col, row = slot % cols, rows - 1 - slot // cols
        draw_card(c, card, deck, x0 + col * CARD_W, y0 + row * CARD_H, pid, ink_saver)
    c.showPage()
    c.save()
    return len(items)


# ---------------------------------------------------------------- documents
def _inline(s: str) -> str:
    s = _esc(s)
    s = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", s)
    s = re.sub(r"(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?!\w)", r"<i>\1</i>", s)
    s = re.sub(r"`(.+?)`", r"<font face='Courier'>\1</font>", s)
    return s


def render_markdown(md: str, out: Path, page: str = "a4", compact: bool = False, title: str = "") -> None:
    base = getSampleStyleSheet()
    fs = 8.6 if compact else 10
    body = ParagraphStyle("body", parent=base["BodyText"], fontName="Helvetica", fontSize=fs,
                          leading=fs * 1.28, spaceAfter=fs * 0.45)
    h1 = ParagraphStyle("h1", parent=base["Heading1"], fontName="Helvetica-Bold", fontSize=fs + 8,
                        leading=fs + 11, spaceAfter=4, alignment=TA_CENTER if compact else 0)
    h2 = ParagraphStyle("h2", parent=base["Heading2"], fontName="Helvetica-Bold", fontSize=fs + 3,
                        leading=fs + 5, spaceBefore=fs * 0.7, spaceAfter=3)
    h3 = ParagraphStyle("h3", parent=base["Heading3"], fontName="Helvetica-Bold", fontSize=fs + 1,
                        leading=fs + 3, spaceBefore=fs * 0.5, spaceAfter=2)
    flow: list = []
    lines = md.splitlines()
    i = 0
    margin = 12 * mm if compact else 18 * mm

    def flush_list(items: list[str], ordered: bool) -> None:
        lf = ListFlowable([ListItem(Paragraph(_inline(t), body), leftIndent=10) for t in items],
                          bulletType="1" if ordered else "bullet", start="1" if ordered else None,
                          bulletFontSize=fs - 1, leftIndent=12)
        flow.append(lf)

    while i < len(lines):
        ln = lines[i].rstrip()
        if not ln.strip():
            i += 1
            continue
        if ln.startswith("<!--"):
            while i < len(lines) and "-->" not in lines[i]:
                i += 1
            i += 1
            continue
        if ln.startswith("# "):
            flow.append(Paragraph(_inline(ln[2:]), h1))
        elif ln.startswith("## "):
            flow.append(Paragraph(_inline(ln[3:]), h2))
        elif ln.startswith("### "):
            flow.append(Paragraph(_inline(ln[4:]), h3))
        elif ln.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                cells = [x.strip() for x in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-{2,}:?", x) for x in cells):
                    rows.append([Paragraph(_inline(x), body) for x in cells])
                i += 1
            t = Table(rows, repeatRows=1, hAlign="LEFT")
            t.setStyle(TableStyle([
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#999999")),
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#EEEEEE")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 2), ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
            ]))
            flow.append(KeepTogether([t, Spacer(1, 4)]))
            continue
        elif re.match(r"^\s*[-*] ", ln) or re.match(r"^\s*\d+\. ", ln):
            ordered = bool(re.match(r"^\s*\d+\. ", ln))
            items = []
            while i < len(lines) and (re.match(r"^\s*[-*] ", lines[i]) or re.match(r"^\s*\d+\. ", lines[i])
                                      or (lines[i].startswith("   ") and lines[i].strip() and items)):
                s = lines[i]
                if re.match(r"^\s*([-*]|\d+\.) ", s):
                    items.append(re.sub(r"^\s*([-*]|\d+\.) ", "", s))
                else:
                    items[-1] += " " + s.strip()
                i += 1
            flush_list(items, ordered)
            continue
        else:
            para = [ln]
            i += 1
            while i < len(lines) and lines[i].strip() and not re.match(r"^(#|\||\s*[-*] |\s*\d+\. )", lines[i]):
                para.append(lines[i].strip())
                i += 1
            flow.append(Paragraph(_inline(" ".join(para)), body))
            continue
        i += 1
    doc = SimpleDocTemplate(str(out), pagesize=PAGES[page], leftMargin=margin, rightMargin=margin,
                            topMargin=margin, bottomMargin=margin, title=title or out.stem,
                            author="Redline contributors")
    doc.build(flow)


def page_count(pdf: Path) -> int:
    data = pdf.read_bytes()
    return len(re.findall(rb"/Type\s*/Page[^s]", data))
