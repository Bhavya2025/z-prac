const $ = id => document.getElementById(id);
const store = chrome.storage.local;
const { names, answer, time, profile, ranges, setup, matching } = ZPrac;
const { mean, spread, goal, goalKey } = Insights;
const fmt = stamp => new Date(stamp).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
const percent = (n,total) => total ? Math.round(n*100/total)+"%" : "—";
const link = id => "review.html?id="+encodeURIComponent(id)+"&"+filters();
const metrics = {
  score: ["Score trend","Score",v=>String(+v.toFixed(1))],
  time: ["Solve time","Seconds per solve",v=>v.toFixed(2)+"s"],
  first: ["First-try rate","First try",v=>+v.toFixed(1)+"%"],
  mistakes: ["Questions to revisit","Mistakes and edits",v=>String(+v.toFixed(1))]
};
let historyRows, rounds, visible, target, index, generation = 0;
let metric, operation;

function filters() {
  return new URLSearchParams({range:$("range").value,metric,op:operation});
}

function saveView() {
  const id=rounds.at(-1).id;
  $("return").href=link(id);
  history.replaceState(null,"","progress.html?id="+id+"&"+filters());
}

function renderChart() {
  const [title,label,format] = metrics[metric];
  const data = Insights.series(rounds,metric);
  const offset = rounds.length-visible.length;
  const values = data.values.slice(offset), comparison = data.rolling.slice(offset);
  $("chartTitle").textContent = title;
  $("seriesLabel").textContent = label;
  $("rollingLabel").hidden = !comparison.some(n => n != null);
  for (const b of $("metric").children) b.setAttribute("aria-pressed",b.value===metric);
  $("legendNote").textContent = rounds.length===1 ? "Finish a second round with these settings to compare." : values.includes(null) ?
    "Gaps indicate rounds without complete solve data. Averages need 10 measured rounds in a row." :
    ($("rollingLabel").hidden ? "The rolling average starts at 10 matching timed rounds." :
    "Click to hold a round or use the arrow keys. Averages include the previous nine matching rounds.");
  function inspect(i,v,avg) {
    index = i;
    const row = visible[i];
    const reading = (v == null ? "No solve data" : label + " · " + format(v)) +
      (avg == null ? "" : "     ·     10-round avg. " + format(avg));
    const when = "Round "+(i+1+offset)+" · "+fmt(row.started);
    $("value").textContent = reading;
    $("when").textContent = when;
    $("detail").href = link(row.id);
    return when + ", " + reading;
  }
  inspect(index,values[index],comparison[index]);
  lineGraph($("timeline"),{ values,comparison,title,format,selected:index,
    axis:i=>"#"+(i+offset+1),read:inspect,percent:metric==="first",
    whole:metric==="score" || metric==="mistakes", guide:metric==="score" ? target : null });
}

function overview() {
  const scores = visible.map(r => r.score);
  const best = visible.reduce((best,r) => r.score >= best.score ? r : best);
  const total = visible.reduce((n,r) => n+r.measured,0);
  const ms = visible.reduce((n,r) => n+r.solvedMs,0);
  const first = visible.reduce((n,r) => n+r.measured-r.corrected,0);
  const sd = spread(scores);
  const n = visible.length;
  const previous = rounds.slice(Math.max(0,rounds.length-2*n),rounds.length-n);
  const delta = previous.length===n ? mean(scores)-mean(previous.map(r=>r.score)) : null;
  $("avg").textContent = mean(scores).toFixed(1);
  $("change").textContent = delta == null ? n+(n===1?" timed round":" timed rounds") :
    (delta>0?"+":"")+delta.toFixed(1)+" vs previous "+n;
  $("bestScore").textContent = best.score;
  $("bestDate").textContent = fmt(best.started);
  $("rate").textContent = percent(first,total);
  $("clean").textContent = first.toLocaleString()+(first===1?" clean solve":" clean solves");
  $("speed").textContent = total ? time(ms/total) : "—";
  $("volume").textContent = total.toLocaleString()+(total===1?" measured solve":" measured solves");
  $("spreadValue").textContent = sd == null ? "—" : sd.toFixed(1);
  const ten = ZPrac.averages(visible).reduce((hi,v) => v!=null && (hi==null || v>hi) ? v : hi,null);
  $("rollingBest").textContent = ten == null ? "—" : ten.toFixed(1);
  renderGoal();
  renderChart();
}

function renderGoal() {
  const last = visible.slice(-10);
  const avg = mean(last.map(r=>r.score));
  $("goal").textContent = target;
  $("recentAvg").textContent = avg.toFixed(1);
  $("fill").style.width = Math.min(100,100*avg/target)+"%";
  $("goalDescription").textContent = last.length===1 ? "Latest score" : "Average of your last "+last.length+" rounds";
  $("goalHint").textContent = "Target pace · "+time(last[0].settings.seconds*1000/target)+" per question";
  $("atGoal").textContent = visible.filter(r=>r.score>=target).length+" / "+visible.length;
}

function editGoal(open) {
  $("targetView").hidden = $("edit").hidden = open;
  $("editor").hidden = !open;
  $("saveError").hidden = true;
  if (open) { $("target").value=target; $("target").select(); }
}
$("edit").onclick = () => editGoal(true);
$("cancel").onclick = () => editGoal(false);
$("editor").onsubmit = async e => {
  e.preventDefault();
  const value = $("target").valueAsNumber;
  const selected = rounds;
  try {
    await store.set({[goalKey(selected[0].settings)]:value});
    if (selected !== rounds) return;
    target=value;
    editGoal(false);
    renderGoal();
    renderChart();
    $("edit").focus();
  } catch { $("saveError").hidden=false; }
};

function element(tag,text,cls) {
  const n = document.createElement(tag);
  if (text != null) n.textContent=text;
  if (cls) n.className=cls;
  return n;
}
function row(body,items) {
  const tr=element("tr");
  for(const item of items) {
    const td=element("td");
    td.append(item);
    tr.append(td);
  }
  body.append(tr);
}

function showDetails({ops,steps,hard},missing) {
  const rows = Object.keys(names).filter(op=>ops[op]).sort((a,b)=>ops[b].ms/ops[b].count-ops[a].ms/ops[a].count);
  $("types").replaceChildren();
  const slowest = rows.length ? ops[rows[0]].ms / ops[rows[0]].count : 0;
  for (const op of rows) {
    const {count,ms,corrected,after,timed}=ops[op];
    const symbol = element("span",op,["blue","orange","green","purple"][Object.keys(names).indexOf(op)]);
    const name=element("span",null,"op-name");
    name.append(symbol,names[op]);
    const avg=element("div",time(ms/count),"op-avg");
    avg.style.setProperty("--width",100*ms/count/(slowest||1)+"%");
    row($("types"),[name,count.toLocaleString(),percent(count-corrected,count),avg,
      timed ? time(after)+(timed<count?"*":"") : "—"]);
  }
  $("sample").textContent = (rows.length ? "Slowest first. Fix time is the total after the first wrong entry or edit." :
    "No measured solves in this selection.") + (missing ? " Some question records were unavailable." : "") +
    (rows.some(op=>ops[op].timed<ops[op].count) ? " * Excludes missing attempt times." : "");
  const stack = document.querySelector(".stack");
  stack.replaceChildren();
  $("components").replaceChildren();
  $("phaseSample").textContent = steps.count ? "Average for "+steps.count.toLocaleString()+
    (steps.count===1?" fully timed solve":" fully timed solves") : "No first-digit data available.";
  const total = steps.first+steps.typing+steps.recovery;
  for (const [key,label,cls] of [["first","To first digit","blue"],["typing","More typing","green"],["recovery","Fixing mistakes","orange"]]) {
    if (!steps.count) break;
    const bar=element("i",null,cls);
    bar.style.width = 100*steps[key]/(total||1)+"%";
    stack.append(bar);
    const part=element("div",null,cls);
    part.append(element("dt",label),element("dd",time(steps[key]/steps.count)));
    $("components").append(part);
  }
  const list=[...hard.values()].sort((a,b) => b.after-a.after);
  const filter=$("operation");
  filter.replaceChildren(new Option("All operations",""));
  for (const op of rows) if (list.some(item=>item.q.op===op)) filter.add(new Option(names[op],op));
  filter.hidden=filter.options.length<=2;
  const dates=new Map(visible.map(r=>[r.id,fmt(r.started)]));
  if (!filter.hidden && list.some(n=>n.q.op===operation)) filter.value=operation;
  filter.onchange=()=>{
    if (operation!==filter.value) {
      operation=filter.value;
      saveView();
      $("detail").href=link(visible[index].id);
    }
    showHard(list.filter(n=>!operation || n.q.op===operation).slice(0,10),dates);
  };
  filter.onchange();
}

function showHard(hard,dates) {
  $("perfect").hidden=!!hard.length;
  $("hard").hidden=$("drill").hidden=!hard.length;
  $("costs").replaceChildren();
  for (const {q,i,id,after} of hard) {
    const view=element("a",dates.get(id));
    view.href=link(id)+"&question="+i;
    const attempts=element("div",null,"guesses");
    for (const a of q.attempts) attempts.append(element("span",a.value,a.kind));
    row($("costs"),[[q.a,q.op,q.b,"=",answer(q)].join(" "),attempts,time(after),time(q.ms),view]);
  }
  $("drill").textContent = "Redo "+hard.length+(hard.length===1?" question":" questions");
  $("drill").href = "review.html?drill=" + hard.map(t=>t.id+"."+t.i).join(",")+"&"+filters();
}

// Limit simultaneous reads when displaying years of locally saved questions.
async function details(token) {
  const stats=Insights.breakdown();
  let missing=false;
  const selected=visible;
  $("loading").textContent="Reading question times…";
  $("loading").hidden=false;
  try {
    for (let i=0;i<selected.length;i+=50) {
      const batch=selected.slice(i,i+50);
      const items=await store.get(batch.map(r=>"questions:"+r.id));
      if (token!==generation) return;
      for (const r of batch) {
        const splits=items["questions:"+r.id];
        if (splits) Insights.addRound(stats,r.id,splits);
        else missing=true;
      }
    }
    showDetails(stats,missing);
    $("loading").hidden=true;
    $("deep").hidden=false;
  } catch { if(token===generation) $("loading").textContent="Couldn’t load question times. Reload to retry."; }
}

async function update(focusId) {
  const token=++generation;
  const settings=historyRows.find(r=>r.id===$("setup").value).settings;
  const key=goalKey(settings);
  const saved=await store.get(key);
  if (token!==generation) return;
  target=goal(settings,saved[key]);
  editGoal(false);
  rounds=matching(historyRows,settings);
  visible=rounds;
  const range=$("range").value;
  if(range.startsWith("last")) visible=rounds.slice(-Number(range.slice(4)));
  if(range.startsWith("days")) {
    const first=new Date();
    first.setHours(0,0,0,0);
    first.setDate(first.getDate()+1-Number(range.slice(4)));
    visible=rounds.filter(r=>r.started>=first.getTime());
  }
  $("dashboard").hidden=!visible.length;
  $("none").hidden=!!visible.length;
  $("loading").hidden=$("deep").hidden=true;
  $("context").textContent=visible.length+" of "+rounds.length+" matching timed round"+(rounds.length===1?"":"s")+" · Redos excluded";
  saveView();
  if (!visible.length) return;
  index=visible.findIndex(r=>r.id===focusId);
  if(index<0) index=visible.length-1;
  overview();
  await details(token);
}

async function init(refresh=false) {
  const data=await store.get("history");
  const params=new URLSearchParams(location.search);
  metric=Object.hasOwn(metrics,params.get("metric")) ? params.get("metric") : "score";
  operation=params.get("op") || "";
  historyRows=(data.history||[]).filter(r=>!r.redo);
  if(!historyRows.length) {
    $("notice").hidden=false;
    $("data").hidden=true;
    $("notice").textContent="Score 20 or more in a timed round to start tracking progress.";
    return;
  }
  $("setup").replaceChildren();
  const options=new Map();
  for (const r of historyRows) {
    const key=setup(r.settings);
    if (options.has(key)) continue;
    options.set(key,r.id);
    $("setup").add(new Option(profile(r.settings)+" · "+ranges(r.settings),r.id));
  }
  const row=historyRows.find(r=>r.id===params.get("id"));
  if(row) $("setup").value=options.get(setup(row.settings));
  const range=params.get("range");
  if ([...$("range").options].some(o=>o.value===range)) $("range").value=range;
  else if(row && matching(historyRows,row.settings).slice(-30).indexOf(row)===-1) $("range").value="all";
  $("data").hidden=false;
  $("notice").hidden=true;
  $("setup").onchange=$("range").onchange=()=>update().catch(fail);
  for (const b of $("metric").children) b.onclick=()=>{
    metric=b.value;
    saveView();
    renderChart();
    if (!$("deep").hidden) $("operation").onchange();
  };
  await update(refresh ? undefined : row?.id);
  if (params.has("edit") && visible.length) editGoal(true);
}
function fail() {
  $("notice").textContent="Couldn’t open progress. Reload to try again.";
  $("notice").hidden=false;
  $("data").hidden=true;
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area!=="local") return;
  if (changes.history) return void init(true).catch(fail);
  if (!visible?.length || !$("editor").hidden) return;
  const settings=visible[0].settings;
  const saved=changes[goalKey(settings)];
  if (saved && target!==saved.newValue) {
    target=goal(settings,saved.newValue);
    renderGoal();
    renderChart();
  }
});
init().catch(fail);
