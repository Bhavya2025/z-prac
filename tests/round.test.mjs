import {strict as assert} from "node:assert";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const code = ["stats.js","round.js"].map(name => readFileSync(new URL("../extension/"+name, import.meta.url), "utf8")).join("\n");
for (const duration of [120, 30, 60, 300, 600]) {
  test("capture the " + duration + " second timer, even when omitted", () => {
    const setup = {
      add:true, sub:true, mul:true, div:true,
      add_left_min:2, add_left_max:100, add_right_min:2, add_right_max:100,
      mul_left_min:2, mul_left_max:12, mul_right_min:2, mul_right_max:100
    };
    if (duration !== 120) setup.duration = duration;
    let update, round, now = 0;
    const elements = {
      ".problem": {textContent:"9 – 4"}, ".correct": {textContent:"Score: 0"},
      ".left": {textContent:"Seconds left: " + duration}, ".end": {style:{}}, ".answer": {}
    };
    const page = {
      querySelector: () => ({querySelector: key => elements[key]}),
      querySelectorAll: () => [{textContent:"init(" + JSON.stringify(setup) + ");"}],
      addEventListener() {}, removeEventListener() {}, hasFocus:()=>true
    };
    runInNewContext(code, {
      window:page, document:page, location:{pathname:"/game"}, crypto:{randomUUID:()=>"test"},
      performance:{now:()=>now}, chrome:{runtime:{sendMessage: m=>{round=m.round;return new Promise(()=>{});}}},
      MutationObserver:class { constructor(fn){ update=fn; } observe(){} disconnect(){} }
    });
    update();
    assert.equal(round,undefined);
    now = 1250;
    elements[".correct"].textContent="Score: 1";
    update();
    now = duration*1000;
    elements[".left"].textContent="Seconds left: 0";
    elements[".answer"].disabled=true;
    update();
    assert.equal(round.settings.seconds,duration);
    assert.equal(round.activeMs,duration*1000);
    assert.equal(round.splits[0].ms,1250);
    assert.equal(round.splits[1].ms,now-1250);
    assert.equal(round.splits[1].solved,false);
  });
}
