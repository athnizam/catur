# Grandmaster Chess Studio

A feature-rich HTML5, CSS3, and modular vanilla JavaScript chess application with zero external npm dependencies.

## Features

- **Realistic Chessboard & Staunton SVG Pieces**: 5 curated board themes (*Tournament Walnut & Maple*, *Classic Rosewood*, *Carrara Marble & Slate*, *Championship Green*, *Midnight Obsidian & Brass*), smooth `translate3d` animations (including castling), drag-and-drop and click-to-move, legal move dots/capture rings, check highlights, and interactive annotation arrows.
- **Full Standard Chess Rules (`0x88` Engine)**: Legal move generation, castling, en passant, promotion picker, threefold repetition, 50-move rule, insufficient material (including timeout vs insufficient material), FEN import/export, and SAN disambiguation.
- **Game Clocks**: Bullet, Blitz, Rapid, Classical, Unlimited, and Custom time controls with Fischer increment and low-time alerts.
- **Notation & PGN**: Interactive two-column move list with history navigation, auto-replay, clipboard copy, `.pgn` download, optional `[%eval]` comments, and PGN/FEN import.
- **AI Opponent & Post-Game Analysis**: Tapered PeSTO + structural evaluation, Negamax alpha-beta search with transposition table, quiescence search, LMR, null-move pruning, 6 difficulty levels (`~450` to `2050+`), live Multi-PV lines, clickable SVG evaluation graph, move classifications (`Book`, `Brilliant`, `Great`, `Best`, `Good`, `Inaccuracy`, `Mistake`, `Blunder`), and accuracy %.
- **Opening Book & Pattern Recognition**: Transposition-aware ECO opening explorer plus live detection of tactical motifs (Fork, Pin, Skewer, Hanging Piece, Battery, Back Rank Weakness), positional structures, and checkmate patterns.
- **Online Multiplayer (WebSocket & WebRTC)**: Zero-dependency Node HTTP + RFC 6455 WebSocket lobby/room server (`server.js`), auto-signaled WebRTC DataChannel mode, and serverless manual copy/paste WebRTC SDP P2P mode.
- **Tournament Mode**: Knockout Brackets, Round-Robin, and Swiss System tournaments with mixed Human/AI rosters, tiebreak scoring, live AI match spectating, headless AI simulation, and PGN analysis integration.

## Quick Start

```bash
npm start
# Open http://localhost:3000
```

## Tests

```bash
npm test
```
