importScripts("stats.js","training.js");

// An open report from the previous version must not keep its worker in charge.
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));

const store = chrome.storage.local;
const review = chrome.runtime.getURL("review.html");
const popup = chrome.runtime.getURL("popup.html");
const alarm = "daily-scores";
const retryDelay = 60 * 60 * 1000;
store.setAccessLevel({ accessLevel:"TRUSTED_CONTEXTS" });

// Serialize local writes. A slow GitHub request never blocks the next round.
let pending = Promise.resolve();
function enqueue(task) {
  pending = pending.then(task, task);
  return pending;
}

function midnight() {
  const next = new Date();
  return next.setHours(24,0,0,0);
}

// Only this projection may leave Chrome. Never copy a whole round or its splits.
function scoreRow({ id, started, day, score, settings }) {
  return { id, day:day || ZPrac.localDay(started), score,
    seconds:settings.seconds, ops:settings.ops.join("") };
}

function backfill(history) {
  const rows = history.filter(r=>!r.redo).map(scoreRow).reverse();
  return { rows, due:rows.length ? Date.now() : null };
}

const pendingCount = backup => backup.rows.length + (backup.removals?.length || 0);

function schedule(backup) {
  if (!pendingCount(backup)) return chrome.alarms.clear(alarm);
  return chrome.alarms.create(alarm,{when:Math.max(backup.due,Date.now()+1000)});
}

async function updateHistory(round, migrating = false) {
  const data = await store.get(["history","interrupted","excluded","backup"]);
  const { history = [], interrupted = [], backup = backfill(history) } = data;
  if (round) {
    if (data.excluded?.some(r=>r.id===round.id)) return false;
    if (interrupted.some(r=>r.id===round.id)) return true;
    if (history.some(r=>r.id===round.id)) return false;
    history.push(ZPrac.summary(round));
    history.sort((a,b) => b.started - a.started);
    if (!round.redo) {
      if (!pendingCount(backup)) backup.due = migrating ? Date.now() : midnight();
      backup.rows.push(scoreRow(round));
    }
  }

  const excluded = new Set(history.filter(r=>!r.redo && r.score<20).map(r=>r.id));
  const changes = {backup};
  if (round) changes["questions:" + round.id] = round.splits;
  if (excluded.size) {
    // Keep the original local details, outside normal history and public uploads.
    changes.interrupted = history.filter(r=>excluded.has(r.id)).concat(interrupted);
    backup.rows = backup.rows.filter(r=>!excluded.has(r.id));
    if (!pendingCount(backup)) {
      backup.due = null;
      delete backup.error;
    }
  }
  if (round || excluded.size) changes.history = history.filter(r=>!excluded.has(r.id));
  if (round || excluded.size || !data.backup) await store.set(changes);
  if (!migrating && (!round || excluded.size || pendingCount(backup)===1)) await schedule(backup);
  return excluded.has(round?.id);
}

// A pending add and a pending removal are mutually exclusive. Queue even
// when the previous upload might have committed without acknowledging it.
async function setExcluded(id,exclude) {
  if (typeof exclude!=="boolean" || !id) return false;
  const {history=[],excluded=[],backup=backfill(history)} = await store.get(["history","excluded","backup"]);
  const [from,to] = exclude ? [history,excluded] : [excluded,history];
  const index = from.findIndex(r=>r.id===id);
  if (index===-1) return to.some(r=>r.id===id);
  const row=from[index];
  if (!row.redo && row.score<20) return false;
  from.splice(index,1);
  to.push(row);
  to.sort((a,b)=>b.started-a.started);
  if (!row.redo) {
    if (!pendingCount(backup)) backup.due=midnight();
    backup.rows=backup.rows.filter(r=>r.id!==id);
    backup.removals=(backup.removals || []).filter(r=>r.id!==id);
    (exclude ? backup.removals : backup.rows).push(scoreRow(row));
  }
  await store.set({history,excluded,backup});
  await schedule(backup);
  return true;
}

async function feedback(id) {
  const {history=[],excluded=[],practice={}}=await store.get(["history","excluded","practice"]);
  if (excluded.some(r=>r.id===id)) return {manual:true};
  const row=history.find(r=>r.id===id);
  if (!row || row.redo) return {};
  const date=Training.day(row);
  const groups=Training.matchingSessions(history,row.settings,date);
  const group=groups.find(g=>g.some(r=>r.id===id));
  const signal=Training.signal(group);
  const time=Training.duration(Training.total(history,date,practice.includeRedos).ms);
  const flag=Training.flag(row);
  let tip=signal.title;
  if (signal.kind==="dip") tip="Median "+signal.prev+" → "+signal.last+" · Try a 10-minute break";
  else if (signal.kind==="flat") tip="Level pace · Try a drill or break";
  else if (signal.kind==="steady" && group.length%3===0) {
    const {dip}=Training.pattern(groups);
    if (dip?.end===group.length*row.settings.seconds/60) tip="Pace often dips by "+dip.end+"m · Check your focus";
  }
  if (flag) tip=flag+" · "+(signal.kind==="dip" ? tip : "Check for distractions");
  const when=date===ZPrac.localDay(Date.now()) ? " today" : " on "+date;
  return {hint:time+when+" · "+tip};
}

const restore = () => updateHistory();

chrome.runtime.onInstalled.addListener(({reason}) => {
  enqueue(async () => {
    // Carry forward completed games still held by the earliest release.
    if (reason==="update" && (await store.get("latest")).latest) {
      const old = await store.get();
      for (const key of Object.keys(old)) {
        if (key.startsWith("pending:")) await updateHistory(old[key],true);
      }
      await updateHistory(old.latest,true);
    }
    await restore();
  });
});
chrome.runtime.onStartup.addListener(()=>enqueue(restore));
// Reloading an unpacked extension can start a worker without an install event.
enqueue(restore);

let sending = false;
async function sendScores(retry = false) {
  if (sending) return;
  sending = true;
  try {
    const {backup} = await enqueue(()=>store.get("backup"));
    if (!backup || !pendingCount(backup) || (retry && !backup.error)) return;
    if (!retry && backup.due>Date.now()) return await schedule(backup);
    // A second alarm covers a browser shutdown or interrupted native message.
    await chrome.alarms.create(alarm,{when:Date.now()+retryDelay});
    const message={action:"backup",scores:backup.rows};
    if (backup.removals?.length) message.remove=backup.removals;
    const result = await chrome.runtime.sendNativeMessage("com.bhavya.z_prac",message).catch(()=>null);
    await enqueue(async () => {
      const {backup:current} = await store.get("backup");
      if (result?.ok) {
        const sent = new Set(backup.rows.map(row=>row.id));
        current.rows = current.rows.filter(row=>!sent.has(row.id));
        if (message.remove) {
          const removed=new Set(message.remove.map(row=>row.id));
          current.removals=current.removals.filter(row=>!removed.has(row.id));
        }
        current.last = Date.now();
        current.due = pendingCount(current) ? midnight() : null;
        delete current.error;
      } else {
        current.error = result?.error || "Check the Z-Prac Mac helper.";
        current.due = Date.now()+retryDelay;
      }
      await store.set({backup:current});
      await schedule(current);
    });
  } finally { sending=false; }
}

chrome.alarms.onAlarm.addListener(event=>{
  if (event.name===alarm) void sendScores();
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  const game = sender.frameId === 0 && sender.origin === "https://arithmetic.zetamac.com"
    && new URL(sender.url).pathname === "/game";
  const local = sender.url?.split("?")[0] === review;
  if (sender.url===popup && message.action==="retryBackup") {
    sendScores(true).then(()=>reply({done:true}),()=>reply({done:false}));
    return true;
  }
  if (game && message.action === "review") {
    const params = new URLSearchParams({id:message.id});
    if (message.redo) params.set("redo","1");
    chrome.tabs.create({url:review + "?" + params});
    return;
  }
  const dashboard=sender.url?.split("?")[0]===chrome.runtime.getURL("training.html");
  if ((local || dashboard || game) && message.action==="exclude") {
    enqueue(async()=>{
      const ok=await setExcluded(message.id,message.exclude);
      return {ok,...(ok && game ? await feedback(message.id) : {})};
    }).then(reply,()=>reply({ok:false}));
    return true;
  }
  if ((game && message.action === "finish") || (local && message.action === "redo")) {
    enqueue(async()=>{
      const interrupted=await updateHistory(message.round);
      return {saved:true,interrupted,...(game && !interrupted ? await feedback(message.round.id) : {})};
    }).then(reply,()=>reply({saved:false}));
    return true;
  }
});
