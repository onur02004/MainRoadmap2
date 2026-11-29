import { moneyCards } from "./cards/money.js";
import { propertyCards } from "./cards/property.js";
import { propertyWildCards } from "./cards/property-wild.js";
import { rentCards } from "./cards/rent.js";
import { actionCards } from "./cards/action.js";
import { quickStartCards } from "./cards/quick-start.js";

export const cardCatalog = [
  ...moneyCards, ...propertyCards, ...propertyWildCards,
  ...rentCards, ...actionCards, ...quickStartCards
];

export const deckSummary = {
  "Quick Start": 4, "Money": 20, "Action": 34,
  "Rent": 13, "Property": 28, "Property Wild": 11
};

const colorNames = {
  "dark-blue": "Dark Blue", brown: "Brown", utility: "Utility", green: "Green",
  yellow: "Yellow", red: "Red", orange: "Orange", pink: "Pink",
  "light-blue": "Light Blue", railroad: "Railroad"
};

const actionValues = {
  "deal-breaker": 5, "just-say-no": 4, "pass-go": 1,
  "forced-deal": 3, "sly-deal": 3, "debt-collector": 3,
  birthday: 2, "double-rent": 1, house: 3, hotel: 4
};

const actionPalette = {
  "deal-breaker": "lavender", "just-say-no": "blue", "pass-go": "sage",
  "forced-deal": "sage", "sly-deal": "sage", "debt-collector": "sage",
  birthday: "peach", "double-rent": "butter", house: "sage", hotel: "blue"
};

function valueSeal(value) {
  return `<span class="corner-value">${value == null ? "" : `M${value}`}</span>`;
}

function mirroredCorners(value) {
  return `<span class="corner-value corner-top">${value == null ? "" : `M${value}`}</span>
          <span class="corner-value corner-bottom">${value == null ? "" : `M${value}`}</span>`;
}

function colorBand(color, text) {
  return `<div class="deed-band band-${color}">${text}</div>`;
}

function rentRows(card) {
  return (card.rent || []).map((amount, index) => {
    const complete = index === card.rent.length - 1;
    const label = complete ? `FULL SET (${card.setSize})` : `${index + 1} ${index === 0 ? "PROPERTY" : "PROPERTIES"}`;
    const icon = complete ? "▰".repeat(Math.min(card.setSize || 1, 4)) : "▱".repeat(index + 1);
    return `<div class="rent-row ${complete ? "complete" : ""}">
      <span class="rent-houses">${icon}</span>
      <span class="rent-label">${label}</span>
      <strong>M${amount}</strong>
    </div>`;
  }).join("");
}

function propertyFace(card, color = card.color, upsideDown = false) {
  return `<section class="property-face ${upsideDown ? "upside-down" : ""}">
    <div class="property-head ${`band-${color}`}">
      ${valueSeal(card.price)}
      <strong>${card.title.toUpperCase()}</strong>
      <small>PROPERTY</small>
    </div>
    <div class="property-rent">
      <div class="rent-title">RENT</div>
      <div class="rent-caption">NUMBER OF PROPERTIES OWNED</div>
      ${rentRows(card)}
    </div>
  </section>`;
}

function propertyArt(card) {
  return `<div class="property-card-art">${propertyFace(card)}</div>`;
}

function wildcardRentRows(card, color) {
  const values = card.rentByColor?.[color] || [];
  const setSize = card.setSizeByColor?.[color] ?? values.length;
  const rows = values.map((amount, index) => {
    const complete = index === values.length - 1;
    const label = complete ? `FULL SET (${setSize})` : `${index + 1} ${index === 0 ? "PROPERTY" : "PROPERTIES"}`;
    const icon = complete ? "▰".repeat(Math.min(setSize || 1, 4)) : "▱".repeat(index + 1);
    return `<div class="rent-row ${complete ? "complete" : ""}">
      <span class="rent-houses">${icon}</span><span class="rent-label">${label}</span><strong>M${amount}</strong>
    </div>`;
  });
  // Keep the table's structure visible before the user fills in the official values.
  if (!rows.length) {
    return `<div class="rent-row"><span class="rent-houses">▱</span><span class="rent-label">1 PROPERTY</span><strong>—</strong></div>
      <div class="rent-row"><span class="rent-houses">▱▱</span><span class="rent-label">2 PROPERTIES</span><strong>—</strong></div>
      <div class="rent-row complete"><span class="rent-houses">▰▰</span><span class="rent-label">FULL SET (${setSize || "?"})</span><strong>—</strong></div>`;
  }
  return rows.join("");
}

function wildcardArt(card) {
  if (card.multicolor || card.noMonetaryValue) {
    return `<div class="multicolor-wild">
      <div class="rainbow-stripe"></div>
      <div class="wild-title">PROPERTY WILD CARD</div>
      <div class="wild-illustration"><span>♙</span></div>
      <p>This card can be used as part of any property set. This card has no monetary value.</p>
      <div class="rainbow-stripe"></div>
    </div>`;
  }
  const [first, second] = card.colors;
  const sideTable = (color) => `<section class="wild-rent-side">
    <div class="wild-rent-heading band-${color}">${colorNames[color].toUpperCase()}</div>
    <div class="rent-caption">RENT IF USED AS ${colorNames[color].toUpperCase()}</div>
    ${wildcardRentRows(card, color)}
  </section>`;
  return `<div class="two-sided-wild">
    <div class="wild-end wild-primary-end">
      <div class="wild-dual-band">
        <span class="wild-color-half band-${first}">${colorNames[first].toUpperCase()}</span>
        <span class="wild-color-half band-${second}">${colorNames[second].toUpperCase()}</span>
      </div>
      ${valueSeal(card.price)}
    </div>
    <div class="wild-rent-comparison">
      ${sideTable(first)}
      <div class="wild-rent-divider"></div>
      ${sideTable(second)}
    </div>
  </div>`;
}

function actionArt(card) {
  const value = actionValues[card.id] ?? null;
  const title = card.title.toUpperCase();
  const theme = actionPalette[card.id] || "sage";
  let center = title;
  if (card.id === "house") center = `<span class="house-icon">⌂</span>HOUSE`;
  if (card.id === "hotel") center = `<span class="hotel-icon">▰</span>HOTEL`;
  if (card.id === "pass-go") center = `<span class="go-icon">2 TANE<br>ÇEK <i>➜</i></span>`;
  if (card.id === "birthday") center = `<span class="cake-icon">♟</span>IT'S MY<br>BIRTHDAY`;
  if (card.id === "double-rent") center = "DOUBLE<br>THE RENT!";
  return `<div class="action-card-art theme-${theme}">
    ${mirroredCorners(value)}
    <div class="action-label">ACTION CARD</div>
    <div class="action-oval">${center}</div>
    <div class="action-copy">${card.description}</div>
  </div>`;
}

function rentArt(card) {
  const colors = card.multicolor ? ["dark-blue","green","yellow","red","pink","orange"] : card.colors;
  const slices = colors.map(color => `<i class="rent-slice slice-${color}"></i>`).join("");
  return `<div class="rent-card-art">
    ${mirroredCorners(card.bankValue ?? null)}
    <div class="action-label">ACTION CARD</div>
    <div class="rent-emblem"><div class="rent-wheel ${card.multicolor ? "rainbow-wheel" : ""}">${slices}</div><strong>RENT</strong></div>
    <div class="rent-card-caption">${card.multicolor ? "WILD RENT" : card.title.toUpperCase()}</div>
    <div class="action-copy">Charge rent for one of your property colors.</div>
  </div>`;
}

function moneyArt(card) {
  return `<div class="money-card-art">
    <div class="money-frame">
      <div class="money-corner">${card.title}</div>
      <div class="money-ornament">✦</div>
      <strong>${card.title}</strong>
      <span>MONOPOLY MONEY</span>
      <div class="money-bottom">BANK NOTE · ${card.value}M</div>
    </div>
  </div>`;
}

function quickStartArt(card) {
  return `<div class="quick-card-art"><div class="quick-frame"><strong>QUICK<br>START</strong><span>RULES REFERENCE</span><p>${card.description}</p></div></div>`;
}

function visualFor(card) {
  if (card.type === "money") return moneyArt(card);
  if (card.type === "property") return propertyArt(card);
  if (card.type === "property-wild") return wildcardArt(card);
  if (card.type === "rent") return rentArt(card);
  if (card.type === "action") return actionArt(card);
  return quickStartArt(card);
}

export function renderCard(card, options = {}) {
  const typeLabel = {
    money: "MONEY", property: "PROPERTY", "property-wild": "PROPERTY WILD CARD",
    rent: "RENT", action: "ACTION CARD", "quick-start": "QUICK START"
  }[card.type] || card.type.toUpperCase();
  const footer = card.type === "money" ? `BANK VALUE · ${card.value}M`
    : card.type === "property" ? `PROPERTY · PRICE M${card.price}`
    : card.type === "property-wild" ? ""
    : card.type === "action" ? card.subtitle
    : card.type === "rent" ? card.title
    : card.subtitle;
  const countLabel = card.type === "property-wild" ? typeLabel : `${typeLabel} · ×${card.count} IN DECK`;
  return `<article class="deal-card type-${card.type}" data-card-id="${card.id}" aria-label="${card.title}">
    <div class="card-inner">
      <div class="card-art">${visualFor(card)}</div>
      <div class="card-meta"><strong>${card.title}</strong><span>${countLabel}</span><small>${footer || ""}</small></div>
    </div>
  </article>`;
}

export function renderCardGrid(container, cards, options = {}) {
  container.innerHTML = cards.map(card => renderCard(card, options)).join("");
}
