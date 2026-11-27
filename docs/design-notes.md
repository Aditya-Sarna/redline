# Design notes

## The one lesson

After 45 minutes of play and a 15-minute debrief, a player can explain one way that a choice rational for one actor raised risk for everyone, and how that risk spread through connected systems.

## Why these mechanisms

| Mechanism | Lesson |
| --- | --- |
| Private Progress, shared Redline | Collective action problem: gains are private, risks are shared |
| Rush cards slightly better for you, worse for the table | Racing dynamics: "if I don't, someone else will" |
| Ring of Systems around a Public Trust hub | Network structure: hubs are robust but spread failure widely |
| Overflow adds Risk to every linked System | Cascading failure in interdependent systems |
| Joint cards need helpers | Coordination works but costs each helper something |
| Events with a "What could go wrong?" question | Anticipating failure before it happens |

## Balance value

value = Progress − 0.75 × Risk added + 1.5 × Risk removed (+ adjustments for draw, redline and remove-all). Bands per kind: Build 0.8–1.6, Rush 1.4–2.6, Protect 2.0–4.6, Joint 2.5–9. A Rush card is a little better for its player than a Build, and that gap is the dilemma.

## Tuning log

| Change | Bot loss rate | Why |
| --- | --- | --- |
| v0: overflow resets the System to Capacity | 88% | Full Systems re-overflow on every new Risk; the hub chain-reacts |
| Reset to Capacity − 1 | 80% | Still too punishing |
| **Reset to half Capacity (printed as R)** | **62%** | Chosen: keeps cascades common (77% of games) while games are winnable |
| Reset to 0 | 31% | Cascades lose their sting; too forgiving for bots, so too easy for people |
| Civil Society goal "2 or fewer overflows" → "3 or fewer different Systems overflow" | — | The goal was almost never met (13% win share); now 16% |

The target loss rate for people is 30–50%. The bots are worse cooperators than people, so 62% for bots is expected to land in range. Revisit after playtest round 2.
