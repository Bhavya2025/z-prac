const $ = id=>document.getElementById(id);
const store=chrome.storage.local;
const {day,shift,active,duration,total}=Training;
const {localDay,profile,ranges,matching,setup}=ZPrac;
const dayTitle = date=>new Date(date+"T12:00:00").toLocaleDateString(undefined,{month:"short",day:"numeric"});
const clock = stamp=>new Date(stamp).toLocaleTimeString(undefined,{hour:"numeric",minute:"2-digit"});
const dateTime = stamp=>new Date(stamp).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
const signed = n=>(n>0?"+":"")+n.toFixed(1);
const review = id=>"review.html?id="+encodeURIComponent(id);
let rows=[], excluded=[], goal=40, include=true, filter="date", comparison="within";
let date=localDay(), sessionId, current, expires, generation=0, shown=20;
const initial=new URLSearchParams(location.search);
if (/^\d{4}-\d\d-\d\d$/.test(initial.get("date")) && initial.get("date")<=date) {
  $("date").value=initial.get("date");
  if ($("date").value) date=$("date").value;
}
if (initial.get("log")==="excluded") filter="excluded";

function node(tag,text,cls) {
  const n=document.createElement(tag);
  if (text!=null) n.textContent=text;
  if (cls) n.className=cls;
  return n;
}

function pick(d) {
  if (!d || d>localDay()) return;
  date=d;
  sessionId=null;
  filter="date";
  shown=20;
  history.replaceState(null,"","training.html?date="+date);
  render();
}

function showTime() {
  const today=localDay();
  $("date").max=today;
  $("date").value=date;
  $("next").disabled=$("today").disabled=date===today;
  const summary=total(rows,date,include);
  const limit=goal*60000;
  const seconds=Math.floor(summary.ms/1000)%60;
  $("minutes").textContent=seconds ? Math.floor(summary.ms/60000)+":"+String(seconds).padStart(2,"0") : duration(summary.ms);
  $("minutes").title=duration(summary.ms);
  $("limit").textContent="of "+goal+" min";
  $("timed").textContent=duration(summary.timed);
  $("redos").textContent=duration(summary.drills);
  $("standard").textContent=duration(summary.standard);
  const scale=100/Math.max(limit,summary.ms);
  const timed=summary.timed*scale;
  const drills=include?summary.drills*scale:0;
  $("timedArc").style.strokeDasharray=timed+" 100";
  $("timedArc").style.visibility=timed?"visible":"hidden";
  $("redoArc").style.strokeDasharray=drills+" 100";
  $("redoArc").style.strokeDashoffset=-timed;
  $("redoArc").style.visibility=drills?"visible":"hidden";
  $("remaining").textContent=(summary.ms>=limit?"Daily goal reached":duration(Math.ceil((limit-summary.ms)/1000)*1000)+" to goal")+
    (include?"":" · Timed only")+(summary.estimated?" · Includes estimates":"");
  const start=shift(date,-((new Date(date+"T12:00:00").getDay()+6)%7));
  $("weekTitle").textContent=dayTitle(start)+" – "+dayTitle(shift(start,6));
  $("nextWeek").disabled=shift(start,7)>today;
  const week=Array.from({length:7},(_,i)=>shift(start,i));
  const days=week.map(d=>total(rows,d,include));
  const max=Math.max(limit,...days.map(d=>d.ms));
  $("days").replaceChildren(...week.map((d,i)=>{
    const value=days[i];
    const b=node("button");
    const label=dayTitle(d)+", "+duration(value.ms);
    b.title=label;
    b.setAttribute("aria-pressed",String(date===d));
    b.disabled=d>today;
    const bar=node("i");
    bar.style.setProperty("--timed",100*value.timed/max+"%");
    bar.style.setProperty("--redo",include ? 100*value.drills/max+"%" : "0%");
    const mark=d>today?"":value.ms ? value.ms<60000?"<1m":Math.floor(value.ms/60000)+"m" : "–";
    const weekday=new Date(d+"T12:00:00").toLocaleDateString(undefined,{weekday:"short"});
    b.append(node("span",mark || " ","short")," ",bar,node("span",weekday));
    b.setAttribute("aria-description",label);
    b.onclick=()=>{pick(d);$("days").children[i].focus({preventScroll:true});};
    return b;
  }));
}

function showSession() {
  expires=null;
  const sessions=Training.sessions(rows.filter(r=>day(r)===date)).reverse();
  current=sessions.find(s=>s.some(r=>r.id===sessionId)) || sessions[0];
  $("session").hidden=sessions.length<2;
  $("sessionEmpty").hidden=!!current;
  $("sessionInfo").hidden=!current;
  const prior=rows.find(r=>!r.redo && day(r)<date);
  if (!current) {
    $("emptyTitle").textContent=date===localDay()?"Ready for your first set?":"No counted rounds this day";
    $("emptyText").textContent="Score 20 or more to start a chart. After six matching rounds you’ll get a pace check.";
    $("recent").hidden=!prior;
    if (prior) {
      $("recent").textContent="See "+dayTitle(day(prior))+" training →";
      $("recent").href="training.html?date="+day(prior);
    }
    return prior;
  }
  const first=current[0], {settings}=first;
  $("session").replaceChildren(...sessions.map((s,i)=>new Option("Session "+(sessions.length-i)+" · "+clock(s[0].started),s[0].id)));
  $("session").value=first.id;
  const count=current.length;
  const length=current.reduce((n,r)=>n+active(r),0);
  $("sessionLabel").textContent=clock(first.started)+" · "+duration(length)+" · "+count+(count===1?" round":" rounds");
  $("sessionSettings").textContent=profile(settings)+" · "+ranges(settings);
  const cue=Training.signal(current);
  const end=current.at(-1).started+settings.seconds*1000;
  const past=Date.now()-end>=600000 || current!==sessions[0] || date!==localDay();
  if (!past) expires=end+600000;
  $("signal").className="signal "+({dip:"caution",flat:"caution",steady:"good",up:"good"}[cue.kind] || "");
  $("signalTitle").textContent=past ? Training.pastTitle[cue.kind] : cue.title;
  $("change").textContent=cue.prev==null?"":"Median "+cue.prev+" → "+cue.last;
  $("signalText").textContent=past ? (cue.kind==="early" ? "This session ended before the six-round comparison." :
    cue.kind==="flat" ? "Three groups of three finished at a similar pace." :
    "Comparing the last three rounds with the three before them.") : cue.detail;
  $("rolling").hidden=count<3;
  const scores=current.map(r=>r.score);
  const medians=scores.map((_,i)=>i<2?null:Training.median(scores.slice(i-2,i+1)));
  const minute=i=>((i+1)*settings.seconds/60)+"m";
  lineGraph($("sessionGraph"),{values:scores,comparison:medians,selected:count-1,
    title:"Score by minute of timed play",axis:minute,whole:true,format:String,
    read(i,v,mid) {
      const row=current[i];
      const info="Round "+(i+1)+" · "+minute(i)+(mid==null?"":" · Median "+mid);
      $("selected").replaceChildren(node("b",v+" solved")," · "+info);
      $("viewRound").href=review(row.id);
      return info+" · "+v+" solved";
    }});
  return current.at(-1);
}

function showPattern(anchor) {
  const box=$("pattern");
  box.replaceChildren();
  $("within").setAttribute("aria-pressed",String(comparison==="within"));
  $("later").setAttribute("aria-pressed",String(comparison==="later"));
  if (!anchor) {
    box.append(node("h3","Building a baseline"),node("p","Your next rounds will show how scores change across a session and what carries over to tomorrow."));
    return;
  }
  const groups=Training.matchingSessions(rows,anchor.settings,date);
  const bars=node("div",null,"segments");
  function segment(label,change,n) {
    const bar=node("div",null,!change ? "" : change<0 ? "loss" : "gain");
    bar.append(node("span",label),node("strong",change==null?"—":signed(change)),node("small",n));
    bars.append(bar);
  }
  if (comparison==="within") {
    const {points,dip}=Training.pattern(groups);
    const n=points[0]?.count || 0;
    const title=dip ? "Pace often drops by "+dip.end+" minutes" : n>=5 ? "No repeated slowdown yet" : "Learning your usual pace";
    const text=dip ? dip.down+" of "+dip.count+" sessions fell below the opening three. Try a break at "+(dip.end-3*anchor.settings.seconds/60)+" minutes." :
      n<5 ? n+" of 5 sessions with at least six rounds. Each block compares its middle score with the opening three." :
      "No block met the drop threshold often enough. Values show the typical score change from the opening three.";
    box.append(node("h3",title),node("p",text));
    for(const p of points) segment("By "+p.end+" min",p.change,p.count+(p.count===1?" session":" sessions"));
  } else {
    const buckets=Training.carry(groups.flat());
    const ready=buckets.filter(b=>b.count>=5);
    let title="Does more time carry over?";
    if (ready.length>=2) {
      const a=ready.at(-2),b=ready.at(-1);
      const diff=b.change-a.change;
      title=(Math.abs(diff)<0.05 ? "Similar next-day change" :
        "Next-day change was "+Math.abs(diff).toFixed(1)+" points "+(diff>0?"higher":"lower"))+
        " after "+b.label+" vs "+a.label+" min";
    }
    box.append(node("h3",title),node("p","Average change in the first three scores the next day, grouped by timed minutes the day before. Compare after five pairs in each group."));
    for(const b of buckets) segment(b.label+" min",b.change,b.count+(b.count===1?" pair":" pairs"));
  }
  const context="28 days · "+profile(anchor.settings)+" · "+ranges(anchor.settings);
  if (bars.childElementCount) {
    if (bars.childElementCount>8) {
      bars.tabIndex=0;
      bars.setAttribute("role","region");
      bars.setAttribute("aria-label","Score changes by practice time");
    }
    box.append(bars);
  }
  box.append(node("p",context,"foot"));
}

async function showDrill(anchor,version) {
  const box=$("drillInfo");
  $("drill").hidden=true;
  if (!anchor) {
    box.replaceChildren(node("strong","Start with mixed play"),node("p","Your slow solves and corrected answers will become a short practice set here."));
    return;
  }
  box.textContent="Checking question times…";
  const recent=matching(rows.filter(r=>r.started<=anchor.started),anchor.settings).slice(-10);
  const redos=rows.filter(r=>r.redo && day(r)===localDay() && setup(r.settings)===setup(anchor.settings));
  const goalKey=Insights.goalKey(anchor.settings);
  const data=await store.get([goalKey,...[...recent,...redos].map(r=>"questions:"+r.id)]);
  if (version!==generation) return;
  const target=Insights.goal(anchor.settings,data[goalKey]);
  const picks=Training.targets(recent,data,1000*anchor.settings.seconds/target,redos);
  const sample=recent.filter(r=>data["questions:"+r.id]).length;
  box.replaceChildren();
  if (!picks.length) {
    box.append(node("strong",sample?"Caught up":"Waiting for question data"),
      node("p",sample?"No more corrections or slow solves to practice today. Check back tomorrow for a fresh review.":"Play a new round to generate a practice set."));
    return;
  }
  const {q}=picks[0];
  const fixes=picks.filter(item=>item.miss).length;
  box.append(node("b",fixes+" corrected · "+(picks.length-fixes)+" slow first tries"),
    node("strong",[q.a,q.op,q.b,"=",ZPrac.answer(q)].join(" ")),node("p",Training.hint(q)),
    node("small","From "+sample+" matching "+(sample===1?"round":"rounds")+" · Target "+(anchor.settings.seconds/target).toFixed(2)+"s per solve"));
  $("drill").textContent="Practice "+picks.length+(picks.length===1?" question":" questions")+" →";
  $("drill").href="review.html?training=1&drill="+picks.map(p=>p.id+"."+p.i).join(",");
  $("drill").hidden=false;
}

function showLog() {
  const list=filter==="excluded"?excluded:filter==="date"?rows.filter(r=>day(r)===date):rows;
  for(const b of document.querySelectorAll(".journal .filter button")) {
    b.setAttribute("aria-pressed",String(b.value===filter));
    if (b.value==="excluded") b.textContent="Excluded"+(excluded.length?" ("+excluded.length+")":"");
  }
  $("count").textContent=list.length;
  $("emptyLog").hidden=!!list.length;
  $("emptyLog").textContent=filter==="excluded"?"No manually excluded rounds. Scores below 20 stay separate.":"No saved rounds here yet.";
  $("more").hidden=shown>=list.length;
  $("log").replaceChildren(...list.slice(0,shown).map(row=>{
    const line=node("div",null,"log-line");
    const link=node("a",filter==="date"?clock(row.started):dateTime(row.started));
    link.href=review(row.id);
    link.append(node("small",row.redo?"Untimed drill":profile(row.settings)));
    const score=node("span");
    score.append(node("strong",row.score),row.redo?"redone":"solved");
    const flag=Training.flag(row);
    const focus=node("span",duration(active(row))+" active");
    if (flag) focus.append(node("small",flag,"away"));
    else if (row.activeMs==null) focus.append(node("small","Estimated"));
    const pace=node("span",row.measured?ZPrac.pace(row)+" / solve":"—");
    const remove=filter!=="excluded";
    const b=node("button",remove?"Exclude":"Restore","exclude"+(remove?"":" restore"));
    b.setAttribute("aria-label",b.textContent+" "+row.score+" at "+dateTime(row.started));
    b.onclick=e=>toggle(row,remove,b,e.detail===0);
    line.append(link,score,focus,pace,b);
    return line;
  }));
}

let dismiss;
async function toggle(row,exclude,b,keyboard) {
  b.disabled=true;
  clearTimeout(dismiss);
  const response=await chrome.runtime.sendMessage({action:"exclude",id:row.id,exclude}).catch(()=>null);
  b.disabled=false;
  $("toast").hidden=false;
  $("toast").querySelector("span").textContent=response?.ok ?
    (row.redo?"Drill":"Score "+row.score)+(exclude?" excluded.":" restored.")+(row.redo?"":" GitHub updates on sync.") :
    "Couldn’t change this round. Try again.";
  $("undo").hidden=!response?.ok;
  $("undo").onclick=e=>toggle(row,!exclude,$("undo"),e.detail===0);
  if (response?.ok && keyboard) $("undo").focus({preventScroll:true});
  dismiss=setTimeout(()=>{if (!$("toast").matches(":focus-within")) $("toast").hidden=true;},7000);
}
$("close").onclick=()=>{$("toast").hidden=true;document.querySelector('.journal [aria-pressed=true]').focus({preventScroll:true});};
document.addEventListener("keydown",e=>{if (e.key==="Escape" && !$("prefs").open && !$("toast").hidden) $("close").click();});

function render() {
  const version=++generation;
  $("training").hidden=false;
  $("notice").hidden=true;
  showTime();
  const anchor=showSession();
  showPattern(anchor);
  showLog();
  showDrill(anchor,version).catch(()=>{
    if (version===generation) $("drillInfo").textContent="Couldn’t read question times. Reload to try again.";
  });
}
$("settings").onclick=()=>{
  $("goal").value=goal;
  $("include").checked=include;
  $("error").hidden=true;
  $("prefs").showModal();
};
$("cancel").onclick=()=>$("prefs").close();
$("goalForm").onsubmit=async e=>{
  e.preventDefault();
  try {
    await store.set({practice:{minutes:$("goal").valueAsNumber,includeRedos:$("include").checked}});
    $("prefs").close();
  } catch { $("error").hidden=false; }
};
$("date").onchange=()=>pick($("date").value || date);
$("today").onclick=()=>pick(localDay());
$("prev").onclick=()=>pick(shift(date,-1));
$("next").onclick=()=>pick(shift(date,1));
$("backWeek").onclick=()=>pick(shift(date,-7));
$("nextWeek").onclick=()=>pick(shift(date,7)>localDay()?localDay():shift(date,7));
$("session").onchange=()=>{ sessionId=$("session").value; render(); };
for (const b of document.querySelectorAll(".returns .filter button")) {
  b.onclick=()=>{comparison=b.id; showPattern(current?.at(-1) || rows.find(r=>!r.redo && day(r)<date));};
}
for(const b of document.querySelectorAll(".journal .filter button")) {
  b.onclick=()=>{filter=b.value;shown=20;showLog();};
}
$("more").onclick=()=>{shown+=20;showLog();};
async function load() {
  const data=await store.get(["history","excluded","practice"]);
  rows=data.history || [];
  excluded=data.excluded || [];
  goal=data.practice?.minutes ?? 40;
  include=data.practice?.includeRedos ?? true;
  render();
}
function fail() {
  $("notice").querySelector("p").textContent="Couldn’t read local practice data. Reload to try again.";
  $("notice").hidden=false;
  $("training").hidden=true;
}
chrome.storage.onChanged.addListener((changes,area)=>{
  if (area==="local" && Object.keys(changes).some(k=>["history","excluded","practice"].includes(k)||k.startsWith("goal:"))) load().catch(fail);
});
let calendarDay=localDay();
function checkDate() {
  if (localDay()===calendarDay) {
    if (expires && Date.now()>=expires) showSession();
    return;
  }
  if (date===calendarDay) {
    date=localDay();
    history.replaceState(null,"","training.html");
  }
  calendarDay=localDay();
  sessionId=null;
  render();
}
setInterval(checkDate,30000);
document.addEventListener("visibilitychange",checkDate);
load().catch(fail);
