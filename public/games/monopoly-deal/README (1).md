# Monopoly Deal — modular card lab

## Contents
- `cards/*.js`: card family data and variants (one file per family)
- `card-renderer.js`: shared renderer and combined card catalog
- `styles/cards.css`: card face and demo styling
- `demo.html`: browser demo with category filters and all variants

## Run the demo
ES modules need to be served over HTTP (opening `demo.html` directly with `file://` may be blocked by the browser).

From this folder run:
```bash
python3 -m http.server 8000
```
Then open:
`http://localhost:8000/demo.html`

## Use from another HTML page
```js
import { cardCatalog, renderCard, renderCardGrid } from "./card-renderer.js";

// Find a specific variant
const rentWild = cardCatalog.find(card => card.id === "rent-wild");

// Render one card
document.querySelector("#preview").innerHTML = renderCard(rentWild);

// Render a selection
renderCardGrid(document.querySelector("#hand"), [
  cardCatalog.find(card => card.id === "money-5"),
  cardCatalog.find(card => card.id === "property-red"),
]);
```

## Notes
- `count` is the number of copies in the supplied 110-card list.
- Two-color rent cards are single variants with a `colors` array, not separate files.
- Property wildcards and wild rent cards use the same shared visual template with variant data.
- The 4 Quick Start cards are counted in the 110-card reference list but should not normally enter the playable draw pile.
- Official property/rent values were not supplied, so they are intentionally not guessed.


## Property deed layout
Property cards use a double-ended deed face: the colored location header and price appear at the top of each half, and the lower half is rotated 180 degrees so the card can be read from either direction. `cards/property.js` contains `price` and `rent` arrays for each property family. Replace `LOCATION NAME` with your own location names when ready.


## Property vs. Property Wildcard
- Single-color property cards show their deed/rent information once.
- Two-color Property Wildcards show one color deed at the top and the other upside down at the bottom. They are still one card and can be assigned to either one color at a time; the rent ladder is shown once in the center.
- Multi-color Property Wildcards use a separate no-monetary-value face.
- Edit the `price` and `rent` fields in `cards/property.js` and `cards/property-wild.js`. The values shown in the supplied wildcard reference image are entered where legible; verify remaining wildcard values against the physical cards before shipping.


## Reference-matched visual pass
The card faces now follow the visual structure of the user's supplied reference photos: narrow cream card stock, fine double-line frames, compact corner value seals, full-width property color bars, rent ladders with small house markers, reversible two-color wild property ends, and centered oval action labels. Location names remain editable placeholders.


## Wild card rent comparison
Two-color wild cards now use the central area for two side-by-side rent tables: one for each orientation/color. The external caption no longer shows deck quantity or the generic "one property" note. Enter the official bank value in `price` and each color's rent ladder in `rentByColor` in `cards/property-wild.js`. Empty values are deliberately shown as dashes until supplied.


## Values completed from physical card photos (v8)
- All 10 standard property families have bank values and rent ladders.
- All seven two-color Property Wild variants have their bank values and separate rent ladders for both orientations.
- The two multicolor Property Wild cards have no monetary value.
- Rent cards now show their bank values: dual-color rent M1, Wild Rent M3.
- Property Wild card footer no longer displays deck quantity or generic usage text; the central area is used for both color-specific rent tables.


## v9 requested refinements
- Two-color Property Wild cards now have only one colored title band. The lower mirrored color/title band has been removed.
- The freed space is used by larger side-by-side rent ladders for both color choices.
- Bank/card values are larger and more legible across property, wild, action, and rent card faces.
- Action card names localized as requested: Deal Breaker → Haciz; Just Say No → Reddet; Pass Go → 2 Tane Çek; Forced Deal → Değiş Tokuş; Sly Deal → Tapu Devri.
