---
name: implement
description: Implementiere gegen vorgegebene spec.md + Tests (erfinde sie nicht), im eigenen Worktree, committe lokal (kein PR). Einzelaufruf-Form; im orchestrierten Lauf spawnt /devloop:loop dies als isolierten Subagenten. Triggers; /devloop:implement, gegen Spec implementieren.
---

# /devloop:implement (Einzelaufruf)

Standalone-Form. Im orchestrierten Lauf nutze **`/devloop:loop`**.

Folge `agents/devloop-implement.md`: `spec.md` + Tests sind **Vorgabe** — nicht ändern. Geschützten Satz **nie** anfassen. Eigener Worktree/Identität, minimal implementieren, **lokal committen; kein PR, kein Push** (den einen PR öffnet der Driver am Ende der Kette, `OPEN_PR`); Verdikt später vom geschützten Runner auf diesem PR. Rotes Verdikt = Defektsignal → Defekt beheben, nicht das Signal. Bei Critic-Befunden je adressiertem Befund Key + `datei:zeile` melden (REQ-IMPL-1).
