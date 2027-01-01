const $ = id => document.getElementById(id);
const { answer, names, missed, time, pace, profile, ranges } = ZPrac;
const url = id => "review.html?id=" + encodeURIComponent(id);
const params = new URLSearchParams(location.search);
const filters = Object.fromEntries(["range","metric","op"].filter(k=>params.has(k)).map(k=>[k,params.get(k)]));
const progress = (id,view=filters) => "progress.html?"+new URLSearchParams({id,...view});
const date = stamp => new Date(stamp).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
const equation = q => [q.a,q.op,q.b,"="].join(" ");
const result = q => !q.solved ? "Time up" : q.corrected ? "Corrected" : "First try";
const color = op => ["blue","orange","green","purple"][Object.keys(names).indexOf(op)];
function node(tag, text, className) {
  const item = document.createElement(tag);
  if (text != null) item.textContent = text;
  if (className) item.className = className;
  return item;
}

function showHistory(history, round) {
  $("total").textContent = history.length;
  let count = 0;
  function more() {
    for (const row of history.slice(count,count+20)) {
      const link = node("a", null, "row");
      link.href = url(row.id);
      if (row.id === round.id) link.setAttribute("aria-current","page");
      const info = node("span",date(row.started));
      info.append(node("small",row.redo ? "Redo · " + row.settings.ops.join(" ") : profile(row.settings)));
      link.append(info,node("strong",row.redo ? row.score + "/" + row.redo.size : row.score));
      $("rounds").append(link);
      count++;
    }
    $("more").hidden = count >= history.length;
  }
  $("more").onclick = more;
  const index = history.indexOf(round);
  do { more(); } while (index >= count);
  const current = $("rounds").querySelector("[aria-current]");
  if (current) $("rounds").scrollTop = current.offsetTop - $("rounds").firstElementChild.offsetTop;
}

function trend(rounds) {
  if (!rounds.length) {
    $("period").textContent = "Score 20 or more with these settings to start a trend.";
    $("best").textContent = $("bestTen").textContent = "—";
    $("paceGoal").hidden = true;
    return;
  }
  const avgs = ZPrac.averages(rounds);
  const best = rounds.reduce((hi,r) => Math.max(hi,r.score),0);
  const record = avgs.reduce((hi,n) => n == null || (hi != null && hi >= n) ? hi : n,null);
  const last = rounds.slice(-30);
  $("period").textContent = last.length < 2 ? "One timed round with these settings" :
    "Last " + last.length + " matching timed rounds";
  $("best").textContent = best;
  $("bestTen").textContent = record == null ? "—" : record.toFixed(1);
  $("qualify").textContent = record == null ? (10-rounds.length) + (rounds.length === 9 ? " more round" : " more rounds") + " for a 10-round average." :
    "Latest 10-round average · " + avgs.at(-1).toFixed(1);
  if (last.length < 2) return;
  const series = last.map(r => r.score);
  const rolling = avgs.slice(-30);
  const high = Math.max(1,...series,...rolling);
  const low = Math.min(...series,...rolling.filter(n => n !== null)) - 1;
  const plot = document.createElementNS("http://www.w3.org/2000/svg","svg");
  plot.setAttribute("viewBox","0 0 250 86");
  plot.setAttribute("role","img");
  plot.setAttribute("aria-label","Scores, oldest first. " + series.join(", "));
  for (const [values,stroke] of [[series,"#2755df"],[rolling,"#138366"]]) {
    const points = [];
    values.forEach((n,i) => {
      if (n == null) return;
      const x = 5+240*i/(last.length-1), y = 80-(n-low)*74/(high-low);
      const dot = document.createElementNS(plot.namespaceURI,"circle");
      dot.setAttribute("cx",x); dot.setAttribute("cy",y); dot.setAttribute("r",3); dot.setAttribute("fill",stroke);
      const title = document.createElementNS(plot.namespaceURI,"title");
      title.textContent = date(last[i].started) + " · " + (values === series ? n + " solved" : "10-round avg. " + n.toFixed(1));
      dot.append(title);
      plot.append(dot);
      points.push(x + "," + y);
    });
    const line = document.createElementNS(plot.namespaceURI,"polyline");
    line.setAttribute("points",points.join(" ")); line.setAttribute("stroke",stroke);
    line.setAttribute("stroke-width",2); line.setAttribute("fill","none");
    plot.prepend(line);
  }
  $("trend").append(plot,node("span","Score","blue"));
  if (record != null) $("trend").append(node("span","10-round avg.","green"));
}

function attempts(container,q) {
  if (!q.attempts && q.corrected) container.append(node("small","Earlier game · digits unavailable"));
  for (const a of q.attempts ?? []) {
    const diff = Number(a.value) - answer(q);
    const why = a.kind === "edit" ? "Edited" : a.kind === "partial" ? "At time up" :
      diff === 0 ? "Check formatting" : Math.abs(diff) + (diff < 0 ? " too low" : " too high");
    const line = node("small",null,"attempt " + a.kind);
    line.append(node("b",a.value),why + " · " + (a.ms/1000).toFixed(3) + "s");
    container.append(line);
  }
}

function timing(splits, solved, selected) {
  let index = Number.isInteger(selected) && selected>=0 && selected<splits.length ?
    selected : Math.max(0,splits.findIndex(missed));
  const unfinished = $("unfinished");
  $("showAll").hidden = !solved.length || solved.length === splits.length;
  unfinished.checked = !solved.length || (!splits.at(-1).solved && index===splits.length-1);
  function draw() {
    const rows = unfinished.checked ? splits : solved;
    const peak = rows.reduce((peak,q) => Math.max(peak,q.ms),1);
    const unit = peak < 1000 ? 100 : peak < 10000 ? 500 : 1000;
    const max = Math.ceil(peak/(2*unit))*2*unit;
    $("peak").textContent = max/1000 + "s";
    $("half").textContent = max/2000 + "s";
    const viewport = $("window");
    viewport.style.setProperty("--minimum",rows.length*6 + "px");
    viewport.style.setProperty("--count",rows.length);
    const bars = $("bars"), slider = $("cursor");
    bars.replaceChildren(...rows.map(q => {
      const bar = node("i",null,(q.solved ? color(q.op) : "grey") + (missed(q) ? " marked" : ""));
      bar.style.height = Math.max(2,100*q.ms/max) + "%";
      return bar;
    }));
    $("last").textContent = rows.length === 1 ? "" : rows.length;
    const dense = viewport.scrollWidth > viewport.clientWidth;
    $("timingHint").textContent = rows.length === 1 ? "Time in seconds" :
      (dense ? "Scroll sideways or use the arrow keys." : "Select a bar to see your answer.") +
      (rows.some(missed) ? " Dots mark mistakes and edits." : "");
    slider.max = rows.length-1;
    slider.disabled = rows.length === 1;
    function select(i) {
      bars.children[index]?.classList.remove("selected");
      index = Math.max(0,Math.min(rows.length-1,i));
      const q = rows[index];
      bars.children[index].classList.add("selected");
      slider.value = index;
      const center = (index+.5) * bars.clientWidth / rows.length;
      if (center < viewport.scrollLeft+4 || center > viewport.scrollLeft + viewport.clientWidth-8)
        viewport.scrollLeft = center - viewport.clientWidth/2;
      const label = "#" + (index+1) + " · " + equation(q) + " " + answer(q);
      const seconds = (q.ms/1000).toFixed(3) + "s";
      slider.setAttribute("aria-valuetext",label + " · " + seconds);
      const title = node("div",null,"row");
      title.append(node("strong",label),node("b",seconds));
      $("focus").replaceChildren(title,node("small",names[q.op] + " · " + result(q) +
        (q.firstKeyMs != null ? " · First digit at " + time(q.firstKeyMs) : "")));
      attempts($("focus"),q);
    }
    slider.oninput = () => select(+slider.value);
    slider.onpointermove = e => {
      if (e.pointerType === "mouse" && !e.buttons) {
        const next = Math.floor(rows.length*e.offsetX/slider.clientWidth);
        if (next !== index) select(next);
      }
    };
    select(index);
  }
  unfinished.onchange = draw;
  draw();
  return i => {
    index = i;
    unfinished.checked = !splits[i].solved;
    draw();
    $("cursor").focus({preventScroll:true});
    document.querySelector(".timing").scrollIntoView({block:"center"});
  };
}

function pacing(row,splits,reveal,saved) {
  const seconds = row.settings.seconds;
  const target = Insights.goal(row.settings,saved);
  const values = Insights.pace(splits,seconds);
  const comparison = values.map((_,t) => target*t/seconds);
  const clock = n => Math.floor(n/60)+":"+String(n%60).padStart(2,"0");
  $("pacing").hidden = false;
  $("goalLabel").textContent = "Goal · "+target+" in "+clock(seconds);
  $("paceGoal").href = $("progressTab").href+"&edit=1";
  const half = values[seconds/2];
  $("halfPace").textContent = half+" solved in the first half and "+(row.score-half)+
    " in the second. Target pace · "+time(seconds*1000/target)+" per question.";
  lineGraph($("paceGraph"),{ values,comparison,selected:seconds,stepped:true,floor:true,whole:true,
    title:"Elapsed time",axis:clock,format:String,read(t,score,plan) {
      const delta = score-Math.floor(plan);
      const label = clock(t)+" · "+score+" solved";
      const gap = !delta ? "On pace" : Math.abs(delta)+(Math.abs(delta)===1?" solve":" solves")+
        (delta>0?" ahead of pace":" behind pace");
      const i = Math.min(score,splits.length-1);
      const q = splits[i];
      $("locate").textContent = "View #"+(i+1)+" · "+[q.a,q.op,q.b].join(" ");
      $("locate").onclick = () => reveal(i);
      $("splitRead").firstElementChild.textContent=label;
      $("splitRead").lastElementChild.textContent=gap;
      return label+" · "+gap+" · Question "+(i+1);
    } });
}

function byType(solved) {
  if (!solved.length) {
    $("operations").textContent = "No questions solved this round.";
    return;
  }
  const rows = Object.keys(names).map(op => {
    const list = solved.filter(q => q.op === op);
    const ms = list.reduce((sum,q) => sum+q.ms,0);
    return { op, list, average:list.length ? ms/list.length : 0 };
  }).filter(row => row.list.length);
  const max = Math.max(1,...rows.map(r => r.average));
  for (const {op,list,average} of rows) {
    const row = node("div",null,"operation " + color(op));
    const text = node("div",null,"row");
    text.append(node("strong",op + "  " + names[op]),node("b",time(average)));
    const meter = node("div",null,"meter"),fill = node("i");
    fill.style.width = (average/max*100) + "%";
    meter.append(fill);
    row.append(text,meter,node("small",list.length + " solved · " + list.filter(missed).length + " corrected"));
    $("operations").append(row);
  }
  const times = solved.map(q => q.ms).sort((a,b) => a-b);
  const median = (times[Math.floor(times.length/2)] + times[Math.floor((times.length-1)/2)]) / 2;
  $("spread").textContent = "Median " + time(median) + " · Fastest " + time(times[0]);
}

function log(splits) {
  const rows = splits.map((q,i) => ({ q,i }));
  const filters = document.querySelectorAll(".filter button");
  function show(button) {
    for (const b of filters) b.setAttribute("aria-pressed",b===button);
    const visible = button === filters[1] ? rows.filter(({q}) => missed(q)) :
      button === filters[2] ? [...rows].sort((a,b) => b.q.ms-a.q.ms) : rows;
    $("answers").replaceChildren(...visible.map(({ q,i }) => {
      const tr = node("tr"), question = node("td",equation(q) + " " + answer(q));
      attempts(question,q);
      tr.append(node("td",i+1),question,node("td",result(q),missed(q)?"warn":""),
        node("td",q.firstKeyMs == null ? "—" : time(q.firstKeyMs)),node("td",time(q.ms)));
      return tr;
    }));
    $("noMistakes").hidden = !!visible.length;
  }
  for (const b of filters) b.onclick = () => show(b);
  show(filters[0]);
}

function report(history, round, splits, selected, savedGoal) {
  const solved = splits.filter(q => q.solved);
  $("layout").hidden = false;
  $("date").textContent = new Date(round.started).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});
  $("settings").textContent = profile(round.settings) + " · " + ranges(round.settings);
  if (round.activeMs!=null) $("settings").append(" · "+Training.duration(Training.active(round))+" active");
  $("score").textContent = round.score;
  $("mean").textContent = pace(round);
  $("accuracy").textContent = solved.length ? Math.round(100*(1-round.corrected/solved.length))+"%" : "—";
  $("misses").textContent = round.misses;
  if (round.redo) {
    $("heading").textContent = "Redo complete";
    $("settings").textContent = "Untimed · " + round.settings.ops.join(" ") + " · " + Training.duration(Training.active(round))+" practice";
    $("scoreLabel").textContent = "Revisited";
    $("original").hidden = false;
    $("original").href = url(round.redo.of);
    if (round.redo.mixed) {
      $("original").textContent = round.redo.training ? "Back to training" : "Back to progress";
      $("original").href = round.redo.training ? "training.html" : progress(round.redo.of,round.redo.filters);
    }
  }
  if (round.misses) {
    $("redo").href = url(round.id)+"&redo=1";
    $("redo").textContent = "Redo mistakes (" + round.misses + ")";
    $("redo").hidden = false;
  }
  if (solved.length !== round.score) {
    $("note").hidden = false;
    $("note").append(" Timing data available for " + solved.length + " of " + round.score + " solved questions.");
  }
  showHistory(history,round);
  trend(ZPrac.matching(history,round.settings));
  if (splits.length) {
    const reveal = timing(splits,solved,selected);
    if (!round.redo && round.measured===round.score && round.elapsed===round.settings.seconds*1000) {
      pacing(round,splits,reveal,savedGoal);
      const key = Insights.goalKey(round.settings);
      chrome.storage.onChanged.addListener((changes,area)=>{
        if (area==="local" && changes[key]) pacing(round,splits,reveal,changes[key].newValue);
      });
    }
  } else document.querySelector(".timing").hidden = true;
  byType(solved);
  log(splits);
}

function redo(round, questions, mixed = false) {
  const deck = ZPrac.shuffled(questions);
  const field = $("answer"), feedback = $("feedback");
  $("practice").hidden = false;
  $("back").href = url(round.id);
  const run = { id:crypto.randomUUID(), started:Date.now(), settings:round.settings,
    redo:{ of:round.redo?.of ?? round.id, size:deck.length }, splits:[], score:0 };
  run.day=ZPrac.localDay(run.started);
  const began=performance.now();
  const stopFocus=ZPrac.trackFocus(()=>performance.now()-began,true);
  if (mixed || round.redo?.mixed) {
    run.redo.mixed = true;
    run.redo.training = params.has("training") || !!round.redo?.training;
    if (run.redo.training) $("practice").querySelector("h1").textContent="Practice set";
    run.redo.filters = round.redo?.filters ?? filters;
    $("back").href = run.redo.training ? "training.html" : progress(run.redo.of,run.redo.filters);
    $("back").textContent = run.redo.training ? "Back to training" : "Back to progress";
  }
  let current, input, start, selected;
  function next() {
    current = deck[run.score];
    input = ZPrac.entry();
    selected = false;
    field.value = "";
    field.style.width = Math.max(4,String(answer(current)).length+1) + "ch";
    $("step").textContent = "Question " + (run.score+1) + " of " + deck.length;
    $("problem").textContent = equation(current);
    feedback.className = "";
    feedback.textContent = "Type the answer to move on.";
    field.focus();
    start = performance.now();
  }
  async function save() {
    run.activeMs ??= stopFocus();
    $("retry").hidden = true;
    field.disabled = true;
    feedback.textContent = "Saving redo…";
    const response = await chrome.runtime.sendMessage({action:"redo",round:run}).catch(() => null);
    if (response?.saved) location.replace(url(run.id));
    else {
      feedback.textContent = "Couldn’t save your redo.";
      $("retry").hidden = false;
    }
  }
  $("retry").onclick = save;
  field.onbeforeinput = () => { selected = field.selectionStart !== field.selectionEnd; };
  field.oninput = event => {
    const ms = Math.round(performance.now()-start);
    const expected = String(answer(current));
    ZPrac.record(input,current,field.value,ms,event.inputType,selected);
    selected = false;
    if (field.value === expected) {
      run.splits.push(ZPrac.split(current,input,ms,true));
      run.score++;
      if (run.score === deck.length) void save();
      else next();
    } else {
      const wrong = field.value.length >= expected.length || !/^-?\d*$/.test(field.value);
      feedback.textContent = wrong ? "Try again" : "Type the answer to move on.";
      feedback.className = wrong ? "warn" : "";
      if (wrong) field.select();
    }
  };
  next();
}

async function openRound() {
  const {history=[],interrupted=[],excluded=[]}=await chrome.storage.local.get(["history","interrupted","excluded"]);
  const manual=excluded.find(r=>r.id===params.get("id"));
  const skipped = manual || interrupted.find(r=>r.id===params.get("id"));
  if (!history.length && !skipped) {
    $("notice").textContent = "Score 20 or more in a timed round to start your history.";
    return;
  }
  const row = skipped ?? history.find(r => r.id === params.get("id")) ?? history[0];
  if (skipped) {
    $("heading").textContent = "Round excluded";
    $("note").hidden = false;
    $("note").textContent = manual ? "Excluded from practice time and stats. You can restore this round here." :
      "Scores below 20 stay out of history, stats and GitHub. You can still review this round here.";
  } else if (Training.flag(row)) {
    $("note").hidden=false;
    $("note").textContent=Training.flag(row)+". Exclude this round if you were interrupted.";
  }
  if (params.has("drill")) {
    // Only local record references travel in links. Answers stay in extension storage.
    const refs = params.get("drill").split(",").slice(0,10).map(ref=>ref.split("."));
    const first = history.find(r=>r.id===refs[0][0] && !r.redo);
    if (!first) throw new Error("No matching practice");
    const valid = new Set(ZPrac.matching(history,first.settings).map(r=>r.id));
    const items = await chrome.storage.local.get(refs.map(([id])=>"questions:"+id));
    const list = refs.filter(([id])=>valid.has(id)).map(([id,i])=>items["questions:"+id]?.[Number(i)])
      .filter(q=>q?.solved && (params.has("training") || missed(q)));
    if (!list.length) throw new Error("No corrections");
    $("notice").hidden = true;
    return redo(first,list,true);
  }
  $("reviewTab").href = url(row.id);
  let focus = row.redo?.of ?? row.id;
  if (interrupted.some(r=>r.id===focus) || excluded.some(r=>r.id===focus)) focus = ZPrac.matching(history,row.settings).at(-1)?.id;
  if (focus) $("progressTab").href = $("explore").href = progress(focus,row.redo?.filters);
  const key = "questions:" + row.id;
  const goalKey = Insights.goalKey(row.settings);
  const saved = await chrome.storage.local.get([key,goalKey]);
  const splits = saved[key] || [];
  const mistakes = splits.filter(missed);
  if (params.has("redo") && mistakes.length && row.id === params.get("id")) redo(row,mistakes);
  else {
    report(history,row,splits,parseInt(params.get("question"),10),saved[goalKey]);
    const button=$("exclude");
    button.hidden=!!skipped && !manual;
    button.textContent=manual ? "Restore round" : "Exclude round";
    button.classList.toggle("restore",!!manual);
    button.title=row.redo ? "Update local practice time" : "Updates stats now and the public score file on daily sync";
    button.onclick=async()=>{
      button.disabled=true;
      const result=await chrome.runtime.sendMessage({action:"exclude",id:row.id,exclude:!manual}).catch(()=>null);
      if (result?.ok) location.replace(url(row.id));
      else {
        button.disabled=false;
        $("note").hidden=false;
        $("note").textContent="Couldn’t change this round. Reload and try again.";
      }
    };
    chrome.storage.onChanged.addListener(changes=>{
      if (changes.excluded && !button.disabled) location.replace(url(row.id));
    });
  }
  $("notice").hidden = true;
}
openRound().catch(() => {
  $("notice").textContent = "Couldn’t open this round. Reload to try again.";
});
