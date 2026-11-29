// Values transcribed from the user's physical-card photos.
// rentByColor arrays are ordered by number of properties owned, ending with full set.
export const propertyWildCards = [
  { id: "wild-dark-blue-green", type: "property-wild", title: "Dark Blue / Green", colors: ["dark-blue", "green"], count: 1, price: 4, rentByColor: { "dark-blue": [3, 8], green: [2, 4, 7] }, setSizeByColor: { "dark-blue": 2, green: 3 }, subtitle: "WILD PROPERTY" },
  { id: "wild-green-railroad", type: "property-wild", title: "Green / Railroad", colors: ["green", "railroad"], count: 1, price: 4, rentByColor: { green: [2, 4, 7], railroad: [1, 2, 3, 4] }, setSizeByColor: { green: 3, railroad: 4 }, subtitle: "WILD PROPERTY" },
  { id: "wild-utility-railroad", type: "property-wild", title: "Utility / Railroad", colors: ["utility", "railroad"], count: 1, price: 2, rentByColor: { utility: [1, 2], railroad: [1, 2, 3, 4] }, setSizeByColor: { utility: 2, railroad: 4 }, subtitle: "WILD PROPERTY" },
  { id: "wild-light-blue-railroad", type: "property-wild", title: "Light Blue / Railroad", colors: ["light-blue", "railroad"], count: 1, price: 4, rentByColor: { "light-blue": [1, 2, 3], railroad: [1, 2, 3, 4] }, setSizeByColor: { "light-blue": 3, railroad: 4 }, subtitle: "WILD PROPERTY" },
  { id: "wild-light-blue-brown", type: "property-wild", title: "Light Blue / Brown", colors: ["light-blue", "brown"], count: 1, price: 1, rentByColor: { "light-blue": [1, 2, 3], brown: [1, 2] }, setSizeByColor: { "light-blue": 3, brown: 2 }, subtitle: "WILD PROPERTY" },
  { id: "wild-pink-orange", type: "property-wild", title: "Pink / Orange", colors: ["pink", "orange"], count: 2, price: 2, rentByColor: { pink: [1, 2, 4], orange: [1, 3, 5] }, setSizeByColor: { pink: 3, orange: 3 }, subtitle: "WILD PROPERTY" },
  { id: "wild-red-yellow", type: "property-wild", title: "Red / Yellow", colors: ["red", "yellow"], count: 2, price: 3, rentByColor: { red: [2, 3, 6], yellow: [2, 4, 6] }, setSizeByColor: { red: 3, yellow: 3 }, subtitle: "WILD PROPERTY" },
  { id: "wild-multicolor", type: "property-wild", title: "Multi-color", colors: ["brown", "light-blue", "pink", "orange", "red", "yellow", "green", "dark-blue", "railroad", "utility"], count: 2, price: null, rentByColor: {}, setSizeByColor: {}, subtitle: "WILD PROPERTY", multicolor: true, noMonetaryValue: true }
];
