const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const nodes = new Map();
function node(id) {
  if (!nodes.has(id)) {
    nodes.set(id, {
      value: "", hidden: false, textContent: "", innerHTML: "",
      classList: { add() {}, remove() {}, toggle() {} },
      querySelector() { return null; },
      querySelectorAll() { return []; },
    });
  }
  return nodes.get(id);
}
const listeners = [];
const ctx = {
  console, Intl, URL, Date,
  window: { matchMedia: () => ({ matches: false }), addEventListener() {} },
  document: {
    querySelector: (sel) => (String(sel).includes("step") ? { dataset: { step: "results" } } : null),
    querySelectorAll: () => [],
    getElementById: node,
    addEventListener: (type, fn) => listeners.push([type, fn]),
    activeElement: null,
  },
  sessionStorage: { getItem: () => null, setItem: () => {} },
  setTimeout, clearTimeout,
};
ctx.window.document = ctx.document;
let source = fs.readFileSync(path.resolve(__dirname, "../assets/tbo-uat/tbo-uat.js"), "utf8");
source = source.replace(/\n  boot\(\);\s*\n\}\)\(\);/, "\n globalThis.logic={state,shareState,shareItineraryText,shareWhatsAppUrl,shareMailtoUrl,shareWaDigits,shareCustomerEmail,knownShareContact,sharePlain};\n})();");
vm.runInNewContext(source, ctx);
const L = ctx.logic;
const flight = {
  ResultIndex: "a", IsLCC: true, IsRefundable: true,
  Fare: { BaseFare: 3000, OfferedFare: 4000, PublishedFare: 4100 },
  FareClassification: { Type: "Regular" },
  Segments: [[{
    Airline: { AirlineCode: "IX", AirlineName: "Air India Express", FlightNumber: "2975" },
    Origin: { Airport: { AirportCode: "MAA", AirportName: "Chennai", Terminal: "1" }, DepTime: "2026-12-30T12:30:00" },
    Destination: { Airport: { AirportCode: "DEL", AirportName: "Delhi", Terminal: "3" }, ArrTime: "2026-12-30T15:20:00" },
    Baggage: "15 KG", CabinBaggage: "7 KG", Duration: 170,
  }]],
};

test("WhatsApp digits keep country code and default a 10-digit Indian mobile to 91", () => {
  assert.equal(L.shareWaDigits("+91 98765 43210"), "919876543210");
  assert.equal(L.shareWaDigits("9876543210"), "919876543210");
  assert.equal(L.shareWaDigits("+91"), "");
  assert.equal(L.shareWaDigits(""), "");
});

test("Share URLs go to the customer when a number or email is present, otherwise keep the old fallback", () => {
  L.shareState.phone = "+91 9876543210";
  L.shareState.email = "guest@example.com";
  assert.match(L.shareWhatsAppUrl("Hello itinerary"), /^https:\/\/wa\.me\/919876543210\?text=/);
  assert.match(L.shareMailtoUrl("Hello itinerary", true), /^mailto:guest@example.com\?subject=/);
  L.shareState.phone = "+91";
  L.shareState.email = "";
  assert.match(L.shareWhatsAppUrl("Hello itinerary"), /^https:\/\/wa\.me\/\?text=/);
  assert.match(L.shareMailtoUrl("Hello itinerary", true), /^mailto:\?subject=/);
  L.shareState.email = "info@sarvadharatravels.in";
  assert.equal(L.shareCustomerEmail(L.shareState.email), "");
  assert.match(L.shareMailtoUrl("Hello itinerary", true), /^mailto:\?subject=/);
});

test("Without fare itinerary contains no fare amounts; public contact stays the same", () => {
  L.state.search = { origin: "MAA", dest: "DEL", adults: 1, children: 0, infants: 0, cabin: 2 };
  L.state.viewGroups = [[flight]];
  L.shareState.oneWay = flight;
  const withFare = L.shareItineraryText(true);
  const noFare = L.shareItineraryText(false);
  assert.match(withFare, /Total fare:/);
  assert.match(withFare, /₹/);
  assert.doesNotMatch(noFare, /Total fare/);
  assert.doesNotMatch(noFare, /Fare:/);
  assert.doesNotMatch(noFare, /₹/);
  assert.doesNotMatch(noFare, /Fare is subject to availability/);
  assert.match(noFare, /\+91 99402 99543/);
  assert.match(noFare, /info@sarvadharatravels\.in/);
  assert.doesNotMatch(noFare, /Grok/i);
});

test("Lead passenger form fills WhatsApp and email; TBO agency mailbox is ignored", () => {
  L.state.pax = [{ CellCountryCode: "+91", ContactNo: "9123456780", Email: "lead@example.com" }];
  const known = L.knownShareContact();
  assert.equal(known.phone, "+919123456780");
  assert.equal(known.email, "lead@example.com");
  L.state.pax = [{ CellCountryCode: "+91", ContactNo: "9123456780", Email: "info@sarvadharatravels.in" }];
  L.state.savedCustomerContact = { email: "saved@example.com", phone: "+919900112233" };
  const saved = L.knownShareContact();
  assert.equal(saved.email, "saved@example.com");
});
