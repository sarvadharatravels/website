const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const path = require("node:path");

const nodes = new Map();
function node(id) { if (!nodes.has(id)) nodes.set(id, {value:"",hidden:false,textContent:"",innerHTML:"",classList:{add(){},remove(){}}}); return nodes.get(id); }
const ctx = { console, Intl, URL, Date, window:{matchMedia:()=>({matches:true})}, document:{querySelector:()=>null,getElementById:node}, sessionStorage:{getItem:()=>null,setItem:()=>{}}, setTimeout,clearTimeout };
let source = fs.readFileSync(path.resolve(__dirname,"../assets/tbo-uat/tbo-uat.js"),"utf8");
source = source.replace(/\n  boot\(\);\s*\n\}\)\(\);/, "\n globalThis.logic={state,nearbyDates,calendarStatus,departureMinutes,validHours,validSearchResults,applyFilters,sortGroups,groupResults,buildFareColumns,findInResults,k3FromFare,ticketItinerary,ticketBreakdown,renderPass,renderPay};\n})();");
vm.runInNewContext(source,ctx);
const L=ctx.logic;
const state=L.state;
const fixture=(id,time,family="Regular")=>({ResultIndex:id,IsLCC:true,IsRefundable:true,Fare:{BaseFare:3000,OfferedFare:4000,PublishedFare:4100},FareClassification:{Type:family},Segments:[[{Airline:{AirlineCode:"IX",AirlineName:"Air India Express",FlightNumber:"2975"},Origin:{Airport:{AirportCode:"BLR",AirportName:"Kempegowda",Terminal:"2"},DepTime:"2026-12-30T"+time+":00"},Destination:{Airport:{AirportCode:"MAA",AirportName:"Chennai",Terminal:"4"},ArrTime:"2026-12-30T23:59:00"},Baggage:"15 KG",CabinBaggage:"7 KG",Duration:65}]]});
test("01:00–23:59 departure filters and chronological sorting",()=>{
 state.timeStart="01:00"; state.timeEnd="23:59";
 assert.equal(L.validHours("00:01","23:59"),true);
 assert.equal(L.validHours("23:59","01:00"),false);
 assert.equal(L.validHours("00:00","23:59"),false);
 const fs=[fixture("late","23:58"),fixture("early","01:00"),fixture("excluded","00:59")];
 assert.equal(L.departureMinutes(fs[0]),1438);
 assert.equal(Array.from(L.applyFilters(fs),r=>r.ResultIndex).join(","),"late,early");
 node("flightSort").value="earliest";
 assert.equal(L.sortGroups(fs.map(r=>[r]))[0][0].ResultIndex,"excluded");
 node("flightSort").value="latest";
 assert.equal(L.sortGroups(fs.map(r=>[r]))[0][0].ResultIndex,"late");
});
test("Seven nearby dates; absent calendar rows are unknown, not sold out",()=>{
 assert.equal(Array.from(L.nearbyDates("2026-12-30")).join(","),"2026-12-27,2026-12-28,2026-12-29,2026-12-30,2026-12-31,2027-01-01,2027-01-02");
 state.lastSearchPayload={depart:"2026-12-30"}; state.calMap={"2026-12-29":{status:"available",fare:5000}};
 state.searchStatus="error";
 assert.equal(L.calendarStatus("2026-12-30").status,"unknown");
 assert.equal(L.calendarStatus("2026-12-31").status,"unknown");
 state.searchStatus="empty";
 assert.equal(L.calendarStatus("2026-12-30").status,"empty");
 assert.equal(L.calendarStatus("2026-12-29").fare,5000);
 assert.equal(L.validSearchResults([[]]),true);
 assert.equal(L.validSearchResults([[{Unexpected:"value"}]]),false);
});
test("Same-price distinct supplier fare IDs remain selectable",()=>{
 const a=fixture("a","12:30","Saver"), b=fixture("b","12:30","Flex"), c=fixture("c","12:30","Flex");
 state.search={origin:"BLR",dest:"MAA",adults:1,children:0,infants:0,cabin:2};
 const groups=L.groupResults([a,b,c]);
 assert.equal(groups[0].length,3);
 assert.equal(L.buildFareColumns(a,[a,b,c],[]).length,3);
});
test("Use supplied K3, never add aggregate and per-type tax twice",()=>{
 const p=[{TaxBreakup:[{key:"K3",value:154}]}];
 assert.equal(L.k3FromFare({TaxBreakup:[{key:"K3",value:154}]},p),154);
 assert.equal(L.k3FromFare({TaxBreakup:[{key:"K3",value:0}]},p),154);
 assert.equal(L.k3FromFare({},[]),null);
 assert.equal(L.k3FromFare({TaxBreakup:[{key:"K3",value:0}]},[]),0);
});
test("Terms acceptance is required before requesting a payment quote",async()=>{
 state.termsAccepted=false;
 await L.renderPay();
 assert.match(node("reviewErr").textContent,/agree/);
});
test("Ticket is printable only when a real PNR, passenger ticket numbers and itinerary are supplied",()=>{
 state.pnr="DEMO01"; state.bookingId="123"; state.ticketed=true;
 state.paidAmount=4314; state.payQuote={total:4314,display:{fare:2495,k3gst:154,feeSurcharge:1665,extras:0}};
 state.booking={Response:{FlightItinerary:{Passenger:[{Title:"Mr",FirstName:"Test",LastName:"Traveller"}],Segments:fixture("a","12:30").Segments}}};
 state.ssrSel=[]; state.group=null;
 L.renderPass(); assert.equal(node("printTicket").hidden,true); assert.match(node("confirmTitle").textContent,/pending/);
 L.ticketItinerary(state.booking).Passenger[0].Ticket={TicketNumber:"000TEST123"}; L.renderPass();
 assert.equal(node("printTicket").hidden,false); assert.match(node("boardPass").innerHTML,/IX 2975/); assert.match(node("boardPass").innerHTML,/000TEST123/); assert.match(node("boardPass").innerHTML,/154\.00/);
 state.payQuote.display.k3gst=null;
 assert.match(L.ticketBreakdown(),/awaiting reconciliation/);
});
