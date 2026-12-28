import { test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const code = name => readFileSync(new URL("../extension/"+name+".js",import.meta.url),"utf8");
const { ZPrac:q, Insights:a } = runInNewContext(code("stats")+"\n"+code("insights")+"\n({ZPrac,Insights})");
const settings = { seconds:120, ops:["+","×"], add:[2,100], addRight:[2,100],factor:[2,12],by:[2,100] };
const row = (score,i) => ({id:"r"+i,started:i*1000,measured:score,corrected:score?1:0,misses:1,score,settings,solvedMs:score*2000});
const data = [...Array(10).fill(30),50,1,0].map(row);

test("Goal and setup compare like rounds and allow a different duration",()=>{
  assert.equal(a.goal(settings),60);
  assert.equal(a.goal({...settings,seconds:30}),15);
  assert.equal(a.goal(settings,54),54);
  assert.notEqual(q.setup(settings),q.setup({...settings,addRight:[2,90]}));
  assert.notEqual(q.setup(settings),q.setup({...settings,seconds:60}));
});
test("Score spread describes the selected rounds and sparse samples get a dash",()=>{
  assert.equal(a.spread([10,14]),2);
  assert.equal(a.spread([40]),null);
  assert.equal(a.spread([3,3,3]),0);
  assert.equal(a.spread([]),null);
});
test("Ten-round series uses full matching history even for a narrower display",()=>{
  assert.deepEqual([...a.series(data,"score").rolling.slice(-5)], [null,30,32,29.1,26.1]);
  assert.deepEqual([...a.series(data,"time").values.slice(-2)],[2,null]);
  assert.equal(a.series(data,"time").rolling.at(-1),null);
  assert.equal(a.series(data,"first").values.at(-1),null);
  assert.equal(a.series(data,"first").values.at(-2),0);
  assert.equal(a.series(data,"mistakes").values.at(-1),1);
  assert.equal(a.series([row(4,1)],"first").values[0],75);
  assert.equal(a.series([{...row(10,0),measured:8}],"first").values[0],null);
});
test("Pace counts completions by elapsed second, handles ties and leaves timeout flat",()=>{
  const splits=[{solved:true,ms:500},{solved:true,ms:500},{solved:true,ms:1400},{solved:false,ms:2600}];
  assert.deepEqual([...a.pace(splits,5)],[0,2,2,3,3,3]);
  assert.deepEqual([...a.pace([{solved:false,ms:2000}],2)],[0,0,0]);
});
test("Time after corrections uses the first attempt only and excludes unfinished answers",()=>{
  const first={a:7,b:8,op:"+",solved:true,ms:2050,firstKeyMs:850,corrected:true,attempts:[{ms:1100,value:"16",kind:"wrong"},{ms:1800,value:"14",kind:"wrong"}]};
  const second={...first,ms:1500,firstKeyMs:1100,corrected:false,attempts:[]};
  const last={...first,solved:false,ms:3000};
  const old={a:3,b:4,op:"×",solved:true,ms:900,corrected:true};
  const stats=a.breakdown();
  a.addRound(stats,"r1",[first,second,last,old]);
  assert.equal(stats.ops["+"].count,2);
  assert.equal(stats.ops["+"].after,950);
  assert.equal(stats.ops["+"].corrected,1);
  assert.equal(stats.ops["×"].count,1);
  assert.equal(stats.steps.first,1950);
  assert.equal(stats.steps.typing,650);
  assert.equal(stats.steps.recovery,950);
  assert.equal(stats.steps.count,2);
  assert.equal(stats.hard.size,1);
  assert.equal([...stats.hard.values()][0].after,950);
});
test("Repeated equations retain their longest correction and the source question",()=>{
  const s={a:12,op:"×",b:91,ms:3200,firstKeyMs:400,solved:true,corrected:true,attempts:[{kind:"wrong",value:"1093",ms:1100}]};
  const stats=a.breakdown();
  a.addRound(stats,"r2",[{...s,ms:1500},s]);
  assert.equal([...stats.hard.values()][0].id,"r2");
  assert.equal([...stats.hard.values()][0].i,1);
  assert.equal([...stats.hard.values()][0].after,2100);
});
