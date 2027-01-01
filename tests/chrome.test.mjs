import { strict as assert } from "node:assert";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { runInNewContext } from "node:vm";

const file = name => readFileSync(new URL("../extension/" + name, import.meta.url), "utf8");
const q = runInNewContext(file("stats.js") + "\nZPrac");
const problem = {a:12, op:"×", b:91};
const log = sequence => {
  const input = q.entry();
  for (const [i,[text, kind, selected]] of sequence.entries())
    q.record(input, problem, text, (i+1)*100, kind, selected);
  return input;
};
const attempts = split => Array.from(split.attempts, a => [a.value, a.kind, a.ms]);

test("Only Zetamac, local storage and the score backup worker have access", () => {
  const manifest = JSON.parse(file("manifest.json"));
  assert.deepEqual(manifest.content_scripts.flatMap(s => s.matches), ["https://arithmetic.zetamac.com/game*"]);
  assert.deepEqual(manifest.permissions,["storage","unlimitedStorage","alarms","nativeMessaging"]);
  assert.match(manifest.content_security_policy.extension_pages,/connect-src 'none'/);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.externally_connectable, undefined);
  for (const js of readdirSync(new URL("../extension/",import.meta.url)).filter(name=>name.endsWith(".js"))) {
    assert.doesNotMatch(file(js), /\bfetch\(|XMLHttpRequest|WebSocket|storage\.sync|sendBeacon/);
    if (js!==manifest.background.service_worker) assert.doesNotMatch(file(js), /sendNativeMessage|connectNative/);
  }
});
test("Clean answer prefixes never count as a mistake", () => {
  const s = q.split(problem, log([["1"],["10"],["109"],["1092"]]), 420, true);
  assert.equal(s.firstKeyMs,100);
  assert.equal(s.corrected,false);
  assert.deepEqual(attempts(s),[]);
});
test("Exact repeated guesses and a run of backspaces preserve just the submitted values", () => {
  const s=q.split(problem, log([["1"],["10"],["109"],["1093"],["109","deleteContentBackward"],["10","deleteContentBackward"],["109"],["1093"],["1082","insertReplacementText",true],["1092","insertReplacementText",true]]),1100,true);
  assert.deepEqual(attempts(s),[["1093","wrong",400],["1093","wrong",800],["1082","wrong",900]]);
  assert.equal(s.corrected,true);
});
test("Overtyping, leading zeros and an edit of a correct prefix remain distinct", () => {
  const s=q.split(problem,log([["1"],["","deleteContentBackward"],["0"],["00"],["001"],["0010"],["00102"],["1","insertText",true],["1092"]]),950,true);
  assert.deepEqual(attempts(s),[["1","edit",100],["00102","wrong",700]]);
});
test("Only numeric guesses in the game field are retained", () => {
  const input=log([["not a number"],["example@a.com"],["1092"]]);
  const s=q.split(problem,input,310,true);
  assert.equal(s.firstKeyMs,300);
  assert.deepEqual(attempts(s),[]);
});
test("Timeout skips an untouched question and a correct prefix, but keeps a wrong prefix", () => {
  const unanswered=q.split(problem,q.entry(),100,false);
  const partial=q.split(problem,log([["10"]]),130,false);
  const missed=q.split(problem,log([["12"]]),130,false);
  assert.equal(q.missed(unanswered),false);
  assert.equal(q.missed(partial),false);
  assert.equal(q.missed(missed),true);
  assert.deepEqual(attempts(partial),[["10","partial",100]]);
  const complete=q.split(problem,log([["1089"]]),130,false);
  assert.deepEqual(attempts(complete),[["1089","wrong",100]]);
  assert(q.missed(complete));
});
test("Redo keeps repeated questions and never mutates the originals", () => {
  const a=[1,2,2,3];
  for (let i=0;i<20;i++) {
    const out=q.shuffled(a);
    assert.notDeepEqual([...out],a);
    assert.deepEqual([...out].sort(),[1,2,2,3]);
  }
  assert.deepEqual(a,[1,2,2,3]);
});
test("Compare matching full rounds only and use all rolling groups of ten", () => {
  const settings={ops:["×"],factor:[2,12],by:[2,100],seconds:120};
  const rounds=[...Array(10).fill(30),50,1].map((score,started)=>({score,started,settings}));
  const mixed=[...rounds,{score:92,started:11,settings,redo:{size:92}},{score:73,settings:{...settings,seconds:30}},{score:64,settings:{...settings,by:[1,20]}}];
  const matching=q.matching(mixed,settings);
  assert.equal(matching.length,12);
  assert.deepEqual([...q.averages(matching)].slice(-4),[null,30,32,29.1]);
});

function background() {
  const saved = {};
  let message, install, startup, alarm;
  let now = new Date(2026,10,18,21,30).getTime();
  class Clock extends Date {
    constructor(...args) { super(...(args.length?args:[now])); }
    static now() { return now; }
  }
  const scheduled = new Map();
  const alarms = {
    onAlarm:{addListener:fn=>{alarm=fn;}},
    create:async (name,{when})=>scheduled.set(name,when),
    clear:async name=>scheduled.delete(name)
  };
  const runtime = {
    getURL: path => "chrome-extension://test/" + path,
    onStartup:{addListener:fn=>{startup=fn;}},
    sendNativeMessage:async ()=>({ok:true}),
    onMessage:{addListener:fn=>{message=fn;}},
    onInstalled:{addListener:fn=>{install=fn;}},
  };
  const local = {
    setAccessLevel:({accessLevel})=>assert.equal(accessLevel,"TRUSTED_CONTEXTS"),
    get:async key=>structuredClone(key ? Object.fromEntries([].concat(key).map(k=>[k,saved[k]])) : saved),
    set:async items=>Object.assign(saved,structuredClone(items))
  };
  const worker = runInNewContext(file("training.js")+"\n"+file("worker.js")+"\n({enqueue,sendScores})", {ZPrac:q, URL, URLSearchParams, Date:Clock, importScripts:()=>{},
    self:{addEventListener(){}}, chrome:{runtime,alarms,storage:{local}}});
  const send = (msg,sender) => new Promise(resolve=>{
    if(!message(msg,sender,resolve)) resolve(null);
  });
  return {saved,local,send,install,startup,runtime,scheduled,drain:()=>worker.enqueue(()=>{}),
    advance:ms=>{now+=ms;}, now:()=>now, run:worker.sendScores, fire:name=>alarm({name})};
}
const game={frameId:0,origin:"https://arithmetic.zetamac.com",url:"https://arithmetic.zetamac.com/game?key=test"};
const finish = started => ({action:"finish",round:{id:String(started),started,settings:{seconds:120,ops:["+","×"]},score:20,splits:[]}});

test("Concurrent tab finishes and repeat delivery retain one local row per round",async()=>{
  const {saved,send}=background();
  await Promise.all([send(finish(1),game),send(finish(2),game),send(finish(2),game)]);
  assert.deepEqual(saved.history.map(r=>r.id),["2","1"]);
});
test("Ignore messages from other pages, embedded frames, and unrequested actions",async()=>{
  const {saved,send,drain}=background();
  await drain();
  const before=structuredClone(saved);
  for (const extra of [{url:game.origin+"/"},{origin:"https://example.test"},{frameId:1}])
    assert.equal(await send(finish(3),{...game,...extra}),null);
  assert.equal(await send({action:"redo",round:finish(4).round},game),null);
  assert.deepEqual(saved,before);
});
test("A local write failure can be retried without duplicate or lost rounds",async()=>{
  const {saved,local,send}=background();
  const set=local.set;
  local.set=async()=>{throw Error("disk unavailable")};
  assert.equal((await send(finish(3),game)).saved,false);
  assert.deepEqual(saved,{});
  local.set=set;
  assert.equal((await send(finish(3),game)).saved,true);
  assert.equal(saved.history.length,1);
});
test("Upgrade retains complete local games, even when the old log had pending entries",async()=>{
  const {saved,install,send}=background();
  saved.latest=finish(1).round;
  saved["pending:1"]=saved.latest;
  saved["pending:2"]=finish(2).round;
  install({reason:"update"});
  await send(finish(3),game);
  assert.deepEqual(saved.history.map(r=>r.id),["3","2","1"]);
});

const popup={url:"chrome-extension://test/popup.html"};
const review={url:"chrome-extension://test/review.html?id=abc"};
const hour=3600000;
test("First update backs up qualifying timed scores, with no questions, guesses, ranges or redos",async()=>{
  const bg=background();
  const first=finish(10).round;
  first.settings.add=[123,456];
  first.splits=[{attempts:[{value:"099"}]}];
  bg.saved.history=[{...finish(20).round,redo:{size:3}},first];
  let delivered;
  bg.runtime.sendNativeMessage=async(host,data)=>{
    assert.equal(host,"com.bhavya.z_prac");
    delivered=structuredClone(data);
    return {ok:true};
  };
  bg.install({reason:"update"});
  await bg.drain();
  await bg.run();
  assert.equal(delivered.action,"backup");
  assert.equal(delivered.scores.length,1);
  assert.deepEqual(Object.keys(delivered.scores[0]).sort(),["day","id","ops","score","seconds"]);
  assert.equal(delivered.scores[0].ops,"+×");
  assert.equal(delivered.scores[0].score,20);
  assert.equal(bg.saved.history[1].splits[0].attempts[0].value,"099");
  assert.deepEqual(bg.saved.backup.rows,[]);
  bg.install({reason:"update"});await bg.drain();
  assert.equal(bg.scheduled.size,0);
});
test("One batch at local midnight, no empty uploads, including after a missed alarm",async()=>{
  const bg=background(), sent=[];
  bg.runtime.sendNativeMessage=async(_,data)=>{sent.push(data);return {ok:true};};
  await bg.startup();
  await bg.run();
  assert.equal(sent.length,0);
  await bg.send(finish(bg.now()),game);
  bg.advance(hour);
  await bg.send(finish(bg.now()),game);
  const redo=finish(bg.now()+1).round;
  redo.redo={size:1};
  await bg.send({action:"redo",round:redo},review);
  assert.equal(bg.saved.backup.rows.length,2);
  assert.equal(bg.scheduled.get("daily-scores"),new Date(2026,10,19).getTime());
  await bg.run();
  assert.equal(sent.length,0);
  bg.advance(12*hour);
  bg.scheduled.clear();
  await bg.startup();
  assert(bg.scheduled.has("daily-scores"));
  await bg.run();
  await bg.run();
  assert.equal(sent.length,1);
  assert.equal(sent[0].scores.length,2);
  assert.equal(sent[0].scores[0].day,"2026-11-18");
  assert.equal(bg.scheduled.size,0);
});
test("Offline retries keep scores, reject website-triggered uploads and clear only on success",async()=>{
  const bg=background();
  await bg.send(finish(100),game);
  bg.advance(5*hour);
  bg.runtime.sendNativeMessage=async()=>{throw Error("offline")};
  await bg.run();
  assert.equal(bg.saved.backup.rows.length,1);
  assert(bg.saved.backup.error);
  assert.equal(bg.scheduled.get("daily-scores"),bg.now()+hour);
  assert.equal(await bg.send({action:"retryBackup"},game),null);
  await bg.send(finish(101),game);
  bg.runtime.sendNativeMessage=async()=>({ok:false,error:"Login failed"});
  await bg.send({action:"retryBackup"},popup);
  assert.equal(bg.saved.backup.error,"Login failed");
  assert.equal(bg.saved.backup.rows.length,2);
  bg.runtime.sendNativeMessage=async()=>({ok:true});
  await bg.send({action:"retryBackup"},popup);
  assert.equal(bg.saved.backup.error,undefined);
  assert.equal(bg.saved.backup.rows.length,0);
  assert.equal(bg.saved.history.length,2);
});
test("A new round saves during upload and remains queued until the next midnight",async()=>{
  const bg=background();
  await bg.send(finish(77),game);
  bg.advance(4*hour);
  let acknowledge, begin;
  const started=new Promise(resolve=>{begin=resolve;});
  bg.runtime.sendNativeMessage=()=>new Promise(resolve=>{acknowledge=resolve;begin()});
  const task=bg.run();
  await started;
  await bg.run();
  assert((await bg.send(finish(78),game)).saved);
  acknowledge({ok:true});
  await task;
  assert.deepEqual(bg.saved.backup.rows.map(s=>s.id),["78"]);
  assert.equal(bg.scheduled.get("daily-scores"),new Date(2026,10,20).getTime());
});

const timed = (id, score, seconds=120) => {
  const msg=finish(id);
  msg.round.score=score;
  msg.round.settings.seconds=seconds;
  return msg;
};

test("Every score below 20 is excluded from the first game, even with no prior average", async()=>{
  const bg=background();
  for (let score=19;score>=0;score--) {
    assert.equal((await bg.send(timed(score,score),game)).interrupted,true);
  }
  assert.deepEqual(bg.saved.history,[]);
  assert.equal(bg.saved.interrupted.length,20);
  assert.deepEqual(bg.saved.backup.rows,[]);
  assert.equal(bg.scheduled.size,0);
  assert.equal((await bg.send(timed(20,20),game)).interrupted,false);
  assert.equal((await bg.send(timed(21,19),game)).interrupted,true);
  assert.deepEqual(bg.saved.history.map(r=>r.score),[20]);
  assert.deepEqual(bg.saved.backup.rows.map(r=>r.score),[20]);
});

test("Interrupted games keep their local questions, never enter the backup and stay excluded after retry",async()=>{
  const bg=background();
  await bg.send(timed(1,30),game);
  const missed=timed(2,0);
  missed.round.splits=[{a:4,b:2,op:"+",solved:false,ms:120000,attempts:[{value:"9"}]}];
  for(let i=0;i<2;i++)assert((await bg.send(missed,game)).interrupted);
  assert.deepEqual(bg.saved["questions:2"],missed.round.splits);
  assert.equal(bg.saved.interrupted.length,1);
  assert.equal(bg.saved.history.length,1);
  const delivered=[];
  bg.runtime.sendNativeMessage=async(_,m)=>{delivered.push(...m.scores);return {ok:true}};
  bg.advance(5*hour);
  await bg.run();
  assert.deepEqual(delivered.map(r=>r.id),["1"]);
  await bg.send(timed(3,7),game);
  assert.equal(bg.saved.backup.rows.length,0);
  assert.equal(bg.scheduled.size,0);
});

test("The same minimum applies to all settings and leaves untimed redos alone",async()=>{
  const bg=background();
  await bg.send(timed(1,28),game);
  await bg.send(timed(2,3,30),game);
  const changed=timed(3,7);
  changed.round.settings.ops=["+"];
  await bg.send(changed,game);
  const redo=timed(4,1).round;
  redo.redo={of:"1",size:1};
  await bg.send({action:"redo",round:redo},review);
  assert((await bg.send(timed(5,8),game)).interrupted);
  const ranges=timed(6,2);
  ranges.round.settings.add=[25,75];
  await bg.send(ranges,game);
  assert.deepEqual(bg.saved.history.map(r=>r.id),["4","1"]);
  assert.deepEqual(bg.saved.backup.rows.map(r=>r.id),["1"]);
});

test("The upgrade filters old games before the first upload and removes only interrupted queued IDs", async()=>{
  for (const queued of [false,true]) {
    const bg=background();
    bg.saved.history=[timed(4,19),timed(3,20),timed(2,10),timed(1,32)].map(m=>q.summary(m.round));
    bg.saved.interrupted=[q.summary(timed(0,0).round)];
    if(queued) bg.saved.backup={rows:[{id:"2"},{id:"3"},{id:"4"}],due:bg.now()+hour};
    await bg.startup();
    await bg.startup();
    assert.deepEqual(bg.saved.history.map(r=>r.id),["3","1"]);
    assert.deepEqual(bg.saved.interrupted.map(r=>r.id).sort(),["0","2","4"]);
    assert.deepEqual(bg.saved.backup.rows.map(r=>r.id),queued?["3"]:["1","3"]);
    if(queued) assert.equal(bg.saved.backup.due,bg.now()+hour);
  }
});

test("Removing the last pending score clears its retry and preserves the last successful backup",async()=>{
  const bg=background();
  const last=bg.now()-hour;
  bg.saved.history=[timed(2,0),timed(1,30)].map(m=>q.summary(m.round));
  bg.saved.backup={rows:[{id:"2"}],due:bg.now(),last,error:"Offline"};
  bg.scheduled.set("daily-scores",bg.now());
  await bg.startup();
  assert.deepEqual(bg.saved.backup,{rows:[],due:null,last});
  assert.equal(bg.scheduled.size,0);
});

const trainingPage={url:"chrome-extension://test/training.html?date=2027-01-01"};
const mark=(id,exclude=true)=>({action:"exclude",id:String(id),exclude});
test("Reversible exclusion removes an accepted 25 from analytics and future uploads without losing its answers",async()=>{
  const bg=background();
  const distract=timed(2,25);
  distract.round.splits=[{solved:false,ms:5000,attempts:[{value:"20"}]}];
  await bg.send(timed(1,35),game);
  await bg.send(distract,game);
  await bg.send(timed(3,40),game);
  for (const sender of [trainingPage,review]) assert.equal((await bg.send(mark(2),sender)).ok,true);
  assert.deepEqual(bg.saved.history.map(r=>r.id),["3","1"]);
  assert.deepEqual(bg.saved.excluded.map(r=>r.id),["2"]);
  assert.deepEqual(bg.saved.backup.rows.map(r=>r.id),["1","3"]);
  assert.deepEqual(bg.saved["questions:2"],distract.round.splits);
  assert.equal((await bg.send(distract,game)).manual,true);
  assert.equal((await bg.send(mark(2,false),trainingPage)).ok,true);
  assert.deepEqual(bg.saved.history.map(r=>r.id),["3","2","1"]);
  assert.deepEqual(bg.saved.excluded,[]);
  assert.equal(bg.saved.backup.removals?.length||0,0);
  assert.deepEqual(bg.saved.backup.rows.map(r=>r.id).sort(),["1","2","3"]);
});

test("Only the selected timed score changes, even if removed during upload and restored during deletion",async()=>{
  const bg=background();
  for(const id of [1,2])await bg.send(timed(id,25),game);
  bg.advance(5*hour);
  const sent=[];
  const sendWhile=async(action)=>{
    let finish,started;
    const ready=new Promise(r=>started=r);
    bg.runtime.sendNativeMessage=async(_,body)=>new Promise(r=>{sent.push(structuredClone(body));finish=r;started()});
    const flight=bg.run();
    await ready;
    await bg.send(action,review);
    finish({ok:true});
    await flight;
  };
  await sendWhile(mark(2));
  assert.deepEqual(bg.saved.backup.rows,[]);
  assert.deepEqual(bg.saved.backup.removals.map(r=>r.id),["2"]);
  assert.equal(bg.saved.backup.due,new Date(2026,10,20).getTime());
  bg.advance(24*hour);
  await sendWhile(mark(2,false));
  assert.deepEqual(sent[1].scores,[]);
  assert.deepEqual(sent[1].remove,[sent[0].scores[1]]);
  assert.equal(bg.saved.backup.removals.length,0);
  assert.deepEqual(bg.saved.backup.rows.map(r=>r.id),["2"]);
});

test("A removal alone survives a failed sync and retry. The under-20 rule cannot be undone.",async()=>{
  const bg=background();
  await bg.send(timed(1,25),game);
  await bg.send(timed(2,19),game);
  assert.equal((await bg.send(mark(2,false),review)).ok,false);
  assert.equal(await bg.send(mark(1),{url:"https://example.org/"}),null);
  bg.advance(5*hour);
  await bg.run();
  await bg.send(mark(1),game);
  const sent=[];
  bg.runtime.sendNativeMessage=async(_,body)=>{sent.push(structuredClone(body));return {ok:sent.length>1}};
  await bg.run();
  assert.equal(sent.length,0);
  bg.advance(24*hour);
  await bg.startup();await bg.run();
  assert(bg.saved.backup.error);
  await bg.send({action:"retryBackup"},popup);
  assert.deepEqual(sent[0],sent[1]);
  assert.equal(sent[0].remove[0].id,"1");
  assert.deepEqual(Object.keys(sent[0].remove[0]).sort(),["day","id","ops","score","seconds"]);
  assert.equal(bg.scheduled.size,0);
  assert.equal(bg.saved.excluded.length,1);
});

test("The game result gives concrete pace feedback, preserves an interruption flag and recognizes recurring drops",async()=>{
  const bg=background();
  const simulate=async(day,scores,away=0)=>{
    let result;
    for (const [i,score] of scores.entries()) {
      const msg=timed(new Date(2026,10,day,9,2*i).getTime(),score);
      msg.round.activeMs=120000-(i===scores.length-1?away:0);
      result=await bg.send(msg,game);
    }
    return result.hint;
  };
  for(let d=1;d<=5;d++){
    const tip=await simulate(d,[31,33,32,26,28,27],d===5?7000:0);
    assert.match(tip,/32 → 27/);
    if (d===5) assert.match(tip,/11m 53s on 2026-11-05.*7s away/);
    else assert.match(tip,/break/);
  }
  const plan=await simulate(6,[33,33,33,33,33,33]);
  assert.match(plan,/often dips by 12m/);
});

test("Excluding and restoring a drill is local and never affects timed score publication",async()=>{
  const bg=background();
  const msg=finish(1);
  msg.action="redo";
  msg.round.redo={of:"a",size:2};
  msg.round.score=2;
  await bg.send(msg,review);
  const before=structuredClone(bg.saved.backup);
  assert.equal((await bg.send(mark(1),trainingPage)).ok,true);
  assert.equal(bg.saved.history.length,0);
  assert.equal((await bg.send(mark(1,false),review)).ok,true);
  assert.equal(bg.saved.history.length,1);
  assert.deepEqual(bg.saved.backup,before);
  assert.equal(bg.scheduled.size,0);
});
