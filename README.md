# Gem Cascade

A small, self-contained **match-3 puzzle game** that runs entirely in the browser.
No build step, no npm install — but it does need its JavaScript and the `assets/icons/`
folder to be present and served together with `index.html` for it to work correctly
and autonomously. A modern browser with JavaScript, Canvas and WebAudio enabled
is required.

Play it live: <https://smartmediagr.github.io/PuzzleGame/>

## Features

- 7×7 match-3 board with drag or tap-tap swapping
- Score, moves (20) and target (3,000) HUD with progress bar
- Cascades multiply your score; auto-shuffle when no moves remain
- **Special gems**
  - Match **4 in a line** → a *line-clearer* (striped gem) that sweeps its whole row/column
  - Match **5 in a line** → a *bomb* that clears a 3×3 area
  - Specials chain-react when one triggers another
- Subtle WebAudio sound effects (pops, whoosh, fanfare) + mute toggle (state saved)
- Personal best score saved locally (localStorage) + idle hint after a few seconds
- High-quality gem icons (Twemoji, CC BY 4.0, plus a hand-drawn gold-bars icon)

## Requirements

- A modern browser (Chrome, Firefox, Safari, Edge) with **JavaScript enabled**.
- The `assets/icons/` directory must sit next to `index.html` — the gem icons are
  loaded via relative paths and the game references them at runtime.
- Canvas and WebAudio support (used for rendering and sound).
- On first load the icons are fetched asynchronously, so the board may briefly
  show plain fallback shapes until they arrive; this is expected and resolves
  within a frame or two. If icons never appear, check that the `assets/` folder
  was copied along with `index.html`.

## Run locally

Any static file server works. The quickest options:

```bash
# Python 3
python3 -m http.server 3000 --bind 0.0.0.0
# then open http://localhost:3000

# Node (npx)
npx serve .
```

Or just double-click `index.html` — icons load via relative paths, so it works from `file://` too.

## Project layout

```
.
├── index.html              # page shell (HTML/CSS) + loads game.js
├── game.js                 # game logic (deferred)
└── assets/icons/           # gem SVG icons
    ├── diamond.svg
    ├── gold-bars.svg
    ├── lollipop.svg
    ├── candy.svg
    ├── clover.svg
    └── crystal.svg
```

## Controls

- **Drag** two neighbouring gems, or **tap** one then tap an adjacent one, to swap.
- Line up 3+ of the same gem to clear them.
- Reach the target score before your moves run out.

## Credits

- Gem icons from [Twemoji](https://github.com/jdecked/twemoji) (CC BY 4.0).
- Gold-bars icon drawn in the same flat style.

## License

MIT — see `LICENSE` (add one if you publish).
