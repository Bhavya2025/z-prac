// Shared by the isolated Zetamac observer, the extension UI and the service worker.
const ZPrac = (() => {
  const names = { "+": "Addition", "−": "Subtraction", "×": "Multiplication", "÷": "Division" };
  function answer({ a, op, b }) {
    switch (op) {
      case "+": return a+b;
      case "−": return a-b;
      case "×": return a*b;
      case "÷": return a/b;
    }
  }

  function entry() {
    return { text:"", at:0, erasing:false, attempts:[] };
  }

  // Zetamac auto-accepts the correct number. A correction ends the previous
  // guess. Keep it once, even if the player holds Backspace for several digits.
  function record(input, problem, value, ms, kind = "", selected = false) {
    const deleting = kind.startsWith("delete");
    const text = /^-?\d{1,20}$/.test(value) ? value : "";
    const old = input.text;
    if (old && !input.erasing && (deleting || selected || !text.startsWith(old))) {
      const expected = String(answer(problem));
      if (old !== expected) input.attempts.push({ value:old, ms:input.at,
        kind:expected.startsWith(old) ? "edit" : "wrong" });
    }
    if (text) input.firstKeyMs ??= ms;
    input.text = text;
    input.at = ms;
    input.erasing = deleting;
  }

  function split(problem, input, ms, solved) {
    const { text, at, firstKeyMs } = input;
    const attempts = [...input.attempts];
    const expected = String(answer(problem));
    if (!solved && text && text !== expected) {
      const kind = text.length < expected.length || input.erasing ? "partial" : "wrong";
      attempts.push({ value:text, ms:at, kind });
    }
    return { a:problem.a, b:problem.b, op:problem.op, ms, solved, firstKeyMs, attempts,
      corrected:attempts.some(a => a.kind !== "partial") };
  }

  function missed(q) {
    return !!q.corrected || !!q.attempts?.some(a => !String(answer(q)).startsWith(a.value));
  }

  function shuffled(items) {
    const copy = items.slice();
    for (let i=copy.length-1; i>0; i--) {
      const j = Math.floor(Math.random()*(i+1));
      [copy[i],copy[j]] = [copy[j],copy[i]];
    }
    if (copy.length > 1 && copy.every((item,i) => item === items[i])) copy.push(copy.shift());
    return copy;
  }

  function summary({ splits, ...round }) {
    const solved = splits.filter(q => q.solved);
    return { ...round, measured:solved.length, elapsed:splits.reduce((n,q) => n+q.ms,0),
      longestMs:splits.reduce((n,q)=>Math.max(n,q.ms),0),
      solvedMs:solved.reduce((n,q) => n+q.ms,0), corrected:solved.filter(q => q.corrected).length,
      misses:splits.filter(missed).length };
  }

  function localDay(stamp=Date.now()) {
    return new Date(stamp-new Date(stamp).getTimezoneOffset()*60000).toISOString().slice(0,10);
  }

  // Retain a duration only, without recording focus events or other tabs.
  function focusClock(start, active, idle=Infinity) {
    let total=0, last=start;
    function change(now,focused) {
      if (active) total+=Math.min(idle,Math.max(0,now-last));
      last=now;
      active=focused;
    }
    return {change,finish(now){ change(now,false); return Math.round(total); }};
  }

  function trackFocus(elapsed, drill=false) {
    const focused=()=>!document.hidden && document.hasFocus();
    const clock=focusClock(0,focused(),drill ? 30000 : Infinity);
    const update=()=>clock.change(elapsed(),focused());
    const events=[[window,"focus"],[window,"blur"],[document,"visibilitychange"]];
    if (drill) events.push([document,"input"]);
    for (const [item,type] of events) item.addEventListener(type,update);
    return (end=elapsed())=>{
      for (const [item,type] of events) item.removeEventListener(type,update);
      return clock.finish(end);
    };
  }

  const setup = s => [s.seconds,s.ops,s.add,s.addRight,s.factor,s.by].join("|");
  function matching(history, settings) {
    const key = setup(settings);
    return history.filter(r => !r.redo && setup(r.settings) === key).sort((a,b) => a.started-b.started);
  }

  function averages(rounds) {
    let total = 0;
    return rounds.map((r,i) => {
      total += r.score - (rounds[i-10]?.score ?? 0);
      return i < 9 ? null : total/10;
    });
  }

  const time = ms => (ms/1000).toFixed(2) + "s";
  const pace = r => r.measured ? time(r.solvedMs / r.measured) : "—";
  const clock = s => s < 60 ? s + " sec" : (s / 60) + " min";
  const profile = s => clock(s.seconds) + " · " + s.ops.join(" ");
  function ranges(s) {
    return [s.add && s.add.join("–") + " + " + s.addRight.join("–"),
      s.factor && s.factor.join("–") + " × " + s.by.join("–")].filter(Boolean).join(" · ");
  }
  return { names, answer, entry, record, split, missed, shuffled, summary, setup, matching, averages, time, pace, profile, ranges, localDay, focusClock, trackFocus };
})();
