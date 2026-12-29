const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const nodes = new Map();
function node(id) {
  if (!nodes.has(id)) {
    nodes.set(id, {
      value: "", hidden: false, textContent: "", innerHTML: "", dataset: {},
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      querySelector() { return null; },
      querySelectorAll() { return []; },
      insertAdjacentHTML() {},
      addEventListener() {},
    });
  }
  return nodes.get(id);
}
const ctx = {
  console, Intl, URL, Date, crypto: { randomUUID: () => "test-idem" },
  window: { matchMedia: () => ({ matches: false }), addEventListener() {}, open() {} },
  document: {
    querySelector: (sel) => (String(sel).includes("step") ? { dataset: { step: "confirm" } } : null),
    querySelectorAll: () => [],
    getElementById: node,
    addEventListener() {},
    activeElement: null,
    body: { classList: { contains() { return false; }, add() {} } },
  },
  sessionStorage: { getItem: () => null, setItem: () => {} },
  setTimeout, clearTimeout,
};
ctx.window.document = ctx.document;
let source = fs.readFileSync(path.resolve(__dirname, "../assets/tbo-uat/tbo-uat.js"), "utf8");
source = source.replace(/\n  boot\(\);\s*\n\}\)\(\);/, "\n globalThis.logic={state,shareState,shareItineraryText,shareWhatsAppUrl,shareMailtoUrl,shareWaDigits,shareCustomerEmail,knownShareContact,customerItineraryText,customerSendState};\n})();");
vm.runInNewContext(source, ctx);
const L = ctx.logic;

const booking = {
  PNR: "ABC123",
  FlightItinerary: {
    PNR: "ABC123",
    Segments: [[{
      Airline: { AirlineCode: "6E", AirlineName: "IndiGo", FlightNumber: "937" },
      Origin: { Airport: { AirportCode: "MAA", CityName: "Chennai", Terminal: "1" }, DepTime: "2026-12-30T05:45:00" },
      Destination: { Airport: { AirportCode: "DEL", CityName: "Delhi", Terminal: "1" }, ArrTime: "2026-12-30T08:35:00" },
      Baggage: "15 KG", CabinBaggage: "7 KG", Duration: 170,
    }]],
  },
};

test("Customer WhatsApp URL uses the entered mobile and keeps country code", () => {
  assert.equal(L.shareWaDigits("+91 98765 43210"), "919876543210");
  assert.match(L.shareWhatsAppUrl("Hello itinerary", "+91 9876543210"), /^https:\/\/wa\.me\/919876543210\?text=/);
  assert.match(L.shareWhatsAppUrl("Hello itinerary", "+91"), /^https:\/\/wa\.me\/\?text=/);
});

test("Customer confirmation itinerary includes the paid fare and public contact", () => {
  L.state.search = { origin: "MAA", dest: "DEL", adults: 1, children: 0, infants: 0, cabin: 1 };
  L.state.booking = booking;
  L.state.pnr = "ABC123";
  L.state.paidAmount = 12383;
  L.state.returnBooking = null;
  const text = L.customerItineraryText();
  assert.match(text, /Flight Booking Itinerary/);
  assert.match(text, /PNR: ABC123/);
  assert.match(text, /Total paid:/);
  assert.match(text, /₹/);
  assert.match(text, /\+91 99402 99543/);
  assert.match(text, /info@sarvadharatravels\.in/);
  assert.doesNotMatch(text, /OfferedFare|wallet cost|markup/i);
  assert.doesNotMatch(text, /Grok/i);
});

test("Lead passenger fills customer send fields; agency mailbox is ignored", () => {
  L.state.pax = [{ CellCountryCode: "+91", ContactNo: "9123456780", Email: "lead@example.com" }];
  const known = L.knownShareContact();
  assert.equal(known.phone, "+919123456780");
  assert.equal(known.email, "lead@example.com");
  L.state.pax = [{ CellCountryCode: "+91", ContactNo: "9123456780", Email: "info@sarvadharatravels.in" }];
  assert.equal(L.knownShareContact().email, "");
  assert.match(L.shareMailtoUrl("Hello itinerary", true, "lead@example.com"), /^mailto:lead@example.com\?subject=/);
});
