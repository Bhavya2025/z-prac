import {test} from "node:test";
import {strict as assert} from "node:assert";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const code = name => readFileSync(new URL("../extension/"+name+".js",import.meta.url),"utf8");
const {Training:t,ZPrac:q}=runInNewContext(["stats","training"].map(code).join("\n")+"\n({Training,ZPrac})");
const setup={seconds:120,ops:["+","×"],add:[2,100],addRight:[2,100],factor:[2,12],by:[2,100]};
const day=n=>new Date(2027,0,n,10).getTime();
const series=(values,d=1)=>values.map((score,i)=>({id:d+"-"+i,score,settings:setup,started:day(d)+i*125000}));
const a=series([29,32,30,31,26,29]);

test("Daily minutes count active time, separate 120-second play, drills and earlier estimates",()=>{
  const data=[...a,{...a[0],started:day(2),id:'tomorrow'}, {...a[1],id:"redo",redo:{},elapsed:55000,activeMs:21000},
    {...a[0],id:"extra",settings:{...setup,seconds:60},activeMs:40000}];
  const d=t.total(data,"2027-01-01",true);
  assert.equal(d.timed,760000);
  assert.equal(d.standard,720000);
  assert.equal(d.drills,21000);
  assert.equal(d.ms,781000);
  assert.equal(d.estimated,6);
  assert.equal(t.total(data,"2027-01-01",false).ms,760000);
  assert.equal(t.total(data,"2027-01-02",true).ms,120000);
  assert.equal(t.total(data,"2026-12-31",true).ms,0);
  assert.equal(t.shift("2027-01-01",-1),"2026-12-31");
  assert.equal(t.shift("2028-02-28",1),"2028-02-29");
});

test("The focus clock ignores background time and limits idle drill gaps",()=>{
  const clock=q.focusClock(0,true);
  clock.change(12000,false);
  clock.change(18000,false);
  clock.change(29000,true);
  assert.equal(clock.finish(120000),103000);
  const redo=q.focusClock(0,true,30000);
  redo.change(8000,true);
  redo.change(65000,false);
  assert.equal(redo.finish(75000),38000);
  assert.equal(q.focusClock(0,false).finish(30000),0);
});

test("Ten minutes off, a settings change and midnight each start a fresh session. Redos are separate.",()=>{
  const other={...a[2],settings:{...setup,addRight:[1,2]}};
  const pause={...a[5],started:a[4].started+120000+600000};
  const rows=[a[0],{...a[1],redo:{}},other,a[3],a[4],pause,series([32],2)[0]];
  const s=t.sessions(rows.reverse());
  assert.deepEqual(Array.from(s,x=>x.length),[1,1,2,1,1]);
  assert.equal(t.sessions([]).length,0);
});

test("A single outlier cannot trigger a break. A substantial fall or a sustained plateau gets a distinct cue",()=>{
  assert.equal(t.signal([]).kind,"empty");
  assert.equal(t.signal(a.slice(0,5)).kind,"early");
  assert.equal(t.signal(series([33,32,34,31,32,20])).kind,"steady");
  assert.equal(t.signal(series([34,35,33,26,27,39])).kind,"dip");
  assert.equal(t.signal(series([27,29,27,34,32,35])).kind,"up");
  assert.equal(t.signal(series([31,32,29,31,32,22,36,31,30])).kind,"flat");
  assert.equal(t.signal(series([33,32,34,39,40,41,30,29,31])).kind,"dip");
});

test("Repeated slowdowns require enough comparable sessions and count only those reaching the block",()=>{
  const ss=Array.from({length:5},(_,i)=>series([35,33,34,23,29,26],i+1));
  assert.equal(t.pattern(ss.slice(0,4)).dip,undefined);
  ss.push(series([26,25,22,29,31,32],6),series([38],7));
  const report=t.pattern(ss);
  assert.equal(report.dip.count,6);
  assert.equal(report.dip.down,5);
  assert.equal(report.dip.end,12);
  assert.equal(t.pattern([a,a,a,a,a]).dip,undefined);
});

test("Measure next-day change on the same settings, excluding missing days and short samples",()=>{
  const rows=[...series(Array(21).fill(30),1),...series([31,35,33],2),
    ...series([39,39,39],4),...series([28,21],5),...series([31,33,34],6)];
  const result=t.carry(rows);
  const bucket=result.find(b=>b.label==="40–59");
  assert.equal(bucket.count,1);
  assert.equal(bucket.change,3);
  assert.equal(result.reduce((n,b)=>n+b.count,0),1);
});

test("Target drills give corrections priority, include costly correct solves, and skip unsolved or duplicate prompts",()=>{
  const split=(op,ms,corrected=false)=>({a:34,b:9,op,ms,corrected,solved:true});
  const picks=t.targets(a,{"questions:1-0":[split("+",9900),split("×",1200,true),split("−",700),split("+",3500),{...split("÷",20000),solved:false}]},2000);
  assert.equal(picks.length,2);
  assert.equal(picks[0].q.op,"×");
  assert.equal(picks[1].q.op,"+");
  assert.equal(picks[1].i,0);
});

test("The drill explains compensation and number groups using the actual operands",()=>{
  assert.match(t.hint({a:48,op:"+",b:39}),/88, then subtract 1/);
  assert.match(t.hint({a:83,op:"−",b:28}),/53, then add 2/);
  assert.match(t.hint({a:8,op:"×",b:49}),/8 × 50 = 400, then subtract 8/);
  assert.match(t.hint({a:372,op:"÷",b:6}),/remaining 12 adds 2 more/);
});

test("Focus flags distinguish background time, an unusually long question, slow overall pace and drills",()=>{
  assert.equal(t.flag({...a[0],activeMs:117001}),"");
  assert.equal(t.flag({...a[0],activeMs:117000}),"3s away");
  assert.equal(t.flag({...a[0],activeMs:120000,longestMs:13000}),"13s on one question");
  assert.equal(t.flag({...a[0],score:20,longestMs:17000}),"");
  assert.equal(t.flag({...a[0],redo:{},elapsed:60000,activeMs:7000,longestMs:41000}),"");
});

test("A clean redo retires a question for the day, a correction leaves it in practice",()=>{
  const prompt={a:27,op:"+",b:98,ms:4000,solved:true};
  const items={"questions:1-0":[prompt,{...prompt,b:99}],"questions:redo":[prompt,{...prompt,b:99,corrected:true}]};
  assert.deepEqual(Array.from(t.targets(a,items,2000,[{id:"redo"}]),item=>item.q.b),[99]);
  assert.equal(t.targets(a,items,2000,[]).length,2);
});

test("Only the chosen 28 days and matching setups contribute to practice patterns",()=>{
  const other={...a[1],settings:{...setup,by:[3,99]}};
  const rows=[...a,other,...series([35,34,37],2),...series([32,32,34],29),...series([25,26,27],30)];
  const groups=t.matchingSessions(rows,setup,"2027-01-29");
  assert.deepEqual(Array.from(groups,g=>t.day(g[0])),["2027-01-02","2027-01-29"]);
  const dayOne=t.matchingSessions([a[0],other,a[2]],setup,"2027-01-01");
  assert.deepEqual(Array.from(dayOne,g=>g.length),[1,1]);
});
