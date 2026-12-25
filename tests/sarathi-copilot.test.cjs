const test=require('node:test'), assert=require('node:assert/strict');
const core=require('../assets/tbo-uat/sarathi-copilot.js');
const fixtureAirports=[{code:"MAA",city:"Chennai"},{code:"DEL",city:"New Delhi"},{code:"BOM",city:"Mumbai"},{code:"BLR",city:"Bengaluru"}];
test("price and duration parsers accept displayed values only",()=>{
 assert.equal(core.money("₹11,785"),11785);assert.equal(core.money("Not available"),null);assert.equal(core.money("₹12,345 plus fee"),null);assert.equal(core.duration("2h 45m · Non stop"),165);assert.equal(core.time("23:59"),1439);assert.equal(core.time("24:00"),null)
});
test("rank actual current fares and choose lowest direct and shortest independently",()=>{
 const flights=[{price:1000,minute:120,flightTime:360,nonStop:false},{price:1500,minute:300,flightTime:150,nonStop:true},{price:1600,minute:1100,flightTime:140,nonStop:true},{price:NaN,minute:100,flightTime:1,nonStop:true}];
 assert.equal(core.ranking(flights,'cheap')[0].price,1000);assert.equal(core.ranking(flights,'direct')[0].price,1500);assert.equal(core.ranking(flights,'quick')[0].price,1600);assert.equal(core.ranking(flights,'evening')[0].price,1600);assert.equal(core.ranking([], 'cheap').length,0)
});
test("language and different travel intents including payment and cancellation",()=>{
 assert.equal(core.langOf("வணக்கம்","en"),"ta");assert.equal(core.langOf("नमस्ते","en"),"hi");assert.equal(core.intent("I paid, where is my ticket?",'confirm'),"payment");assert.equal(core.intent("What is the cancellation charge?",'quote'),"fare");assert.equal(core.intent("lowest fare",'results'),"cheap");assert.equal(core.intent("and then?",'results',"direct"),"direct")
});
test("draft route requires known distinct airports; rejects return and invalid date",()=>{
 const now=new Date(2026,11,25);
 assert.deepEqual(core.draftRoute("Chennai to Delhi tomorrow",fixtureAirports,now),{from:"MAA",to:"DEL",date:"2026-12-26"});
 assert.equal(core.draftRoute("Chennai to Delhi return",fixtureAirports,now),null);
 assert.equal(core.draftRoute("MAA to MAA",fixtureAirports,now),null);
 assert.equal(core.draftRoute("Atlantis to Delhi",fixtureAirports,now),null);
 assert.equal(core.completeDate("2027-02-30",now),"");
 assert.equal(core.completeDate("2026-12-24",now),"")
});
test("accidental private details are blocked and ordinary questions remain",()=>{
 assert.equal(core.sensitive("my card number is 4111 1111 1111 1111"),true);assert.equal(core.sensitive("my email is person@example.com"),true);assert.equal(core.sensitive("PNR is ABC123"),true);assert.equal(core.sensitive("what is my PNR?"),false);assert.equal(core.sensitive("compare flights tomorrow"),false)
});
test("worker rejects wrong origins, booking-specific questions and missing rate-limit config",async()=>{
 const {default:worker,validate}=await import("../sarathi-worker/index.mjs");
 const req=(body,origin="https://sarvadharatravels.in")=>new Request("https://test.example/chat",{method:"POST",headers:{"content-type":"application/json",origin,"CF-Connecting-IP":"192.0.2.1"},body:JSON.stringify(body)});
 const good={question:"Hello, can you explain your website?",language:"en",stage:"search",history:[]};
 assert.equal((await worker.fetch(req(good,"https://evil.example"),{})).status,403);
 assert.equal((await worker.fetch(req(good),{})).status,503);
 assert.equal(validate({...good,question:"I paid for my flight"}),null);
 assert.equal(validate({...good,question:"my address is name@example.com"}),null);
 assert.equal(validate(good).question,good.question)
});
test("worker returns generic error on unavailable model and does not require live credentials",async()=>{
 const {default:worker}=await import("../sarathi-worker/index.mjs");
 const req=()=>new Request("https://test.example/chat",{method:"POST",headers:{"content-type":"application/json",origin:"https://sarvadharatravels.in","CF-Connecting-IP":"192.0.2.1"},body:JSON.stringify({question:"Hello",language:"en",stage:"search",history:[]})});
 let env={SARATHI_RATE:{limit:async()=>({success:false})},SARATHI_GLOBAL_RATE:{limit:async()=>({success:true})}};
 assert.equal((await worker.fetch(req(),env)).status,429);
 env.SARATHI_RATE={limit:async()=>({success:true})};
 assert.equal((await worker.fetch(req(),env)).status,503);
});
test("OpenAI adapter uses server secret, bounds output, and extracts plain text (mock provider)",async()=>{
 const {default:worker}=await import("../sarathi-worker/index.mjs");
 const real=global.fetch;
 try {
   global.fetch=async(url,opt)=>{
     assert.equal(url,"https://api.openai.com/v1/responses");
     assert.equal(opt.headers.Authorization,"Bearer test-only");
     const b=JSON.parse(opt.body);assert.equal(b.store,false);assert.equal(b.max_output_tokens,350);
     assert.equal(b.input.at(-1).content,"Hello");
     return Response.json({output:[{type:"message",content:[{type:"output_text",text:"Hello! How can I help you plan your journey?"}]}]})
   };
   const req=new Request("https://test.example/chat",{method:"POST",headers:{"content-type":"application/json",origin:"https://sarvadharatravels.in","CF-Connecting-IP":"192.0.2.1"},body:JSON.stringify({question:"Hello",language:"en",stage:"search",history:[]})});
   const env={SARATHI_RATE:{limit:async()=>({success:true})},SARATHI_GLOBAL_RATE:{limit:async()=>({success:true})},SARATHI_PROVIDER:"openai",OPENAI_MODEL:"mock",OPENAI_API_KEY:"test-only"};
   const res=await worker.fetch(req,env);assert.equal(res.status,200);assert.match((await res.json()).reply,/How can I help/);
 }finally{global.fetch=real}
});
