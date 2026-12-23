# Static audit and fixes

Branch: `audit/chess-engine-review`

## Changes applied

1. **Quiescence search in check** — when the side to move is in check, the search no longer uses stand-pat evaluation, generates all pseudo-legal moves (including quiet evasions), disables delta pruning for that node, and returns a mate score when no legal evasion exists.
2. **FEN parsing** — validates the active color, castling field (including duplicate/unknown flags), en-passant target rank/square, move counters, pawn back-rank placement, and exactly one king per color. Parsing is performed in temporary state so invalid input does not partially overwrite the current board.
3. **Static file path containment** — replaces unsafe string-prefix checking with `path.relative()` containment validation.

## Not changed yet

- **Authoritative multiplayer move validation** is not implemented in this pass. The current server relays gameplay messages; safely enforcing turn ownership and legal moves requires matching the exact client move payload, game lifecycle, rematch, and WebRTC signaling protocol. A partial server-side check could break legitimate clients or create inconsistent game state. This remains a high-priority follow-up.

## Verification status

Regression tests were added in `tests/security-regressions.test.js`. The GitHub connector can write source files, but this session has not executed the repository's Node test suite or a browser/multiplayer integration test. Treat the changes as committed source updates pending CI/runtime verification.
