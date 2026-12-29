importScripts("stats.js");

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
  const date = new Date(started);
  const local = new Date(started-date.getTimezoneOffset()*60000);
  return { id, day:day || local.toISOString().slice(0,10), score,
    seconds:settings.seconds, ops:settings.ops.join("") };
}

function backfill(history) {
  const rows = history.filter(r=>!r.redo).map(scoreRow).reverse();
  return { rows, due:rows.length ? Date.now() : null };
}

function schedule(backup) {
  if (!backup.rows.length) return chrome.alarms.clear(alarm);
  return chrome.alarms.create(alarm,{when:Math.max(backup.due,Date.now()+1000)});
}

// History is newest first. Judge each score against earlier counted games only.
function interruptedIds(history) {
  const groups = new Map(), excluded = new Set();
  for (let i=history.length-1; i>=0; i--) {
    const r = history[i];
    if (r.redo) continue;
    const key = ZPrac.setup(r.settings);
    const group = groups.get(key) ?? {total:0,count:0};
    if (r.score < 10 && group.total > 20*group.count) {
      excluded.add(r.id);
      continue;
    }
    group.total += r.score;
    group.count++;
    groups.set(key,group);
  }
  return excluded;
}

async function updateHistory(round, migrating = false) {
  const data = await store.get(["history","interrupted","backup"]);
  const { history = [], interrupted = [], backup = backfill(history) } = data;
  if (round) {
    if (interrupted.some(r=>r.id===round.id)) return true;
    if (history.some(r=>r.id===round.id)) return false;
    history.push(ZPrac.summary(round));
    history.sort((a,b) => b.started - a.started);
    if (!round.redo) {
      if (!backup.rows.length) backup.due = migrating ? Date.now() : midnight();
      backup.rows.push(scoreRow(round));
    }
  }

  const excluded = interruptedIds(history);
  const changes = {backup};
  if (round) changes["questions:" + round.id] = round.splits;
  if (excluded.size) {
    // Keep the original local details, outside normal history and public uploads.
    changes.interrupted = history.filter(r=>excluded.has(r.id)).concat(interrupted);
    backup.rows = backup.rows.filter(r=>!excluded.has(r.id));
    if (!backup.rows.length) {
      backup.due = null;
      delete backup.error;
    }
  }
  if (round || excluded.size) changes.history = history.filter(r=>!excluded.has(r.id));
  if (round || excluded.size || !data.backup) await store.set(changes);
  if (!migrating && (!round || excluded.size || backup.rows.length===1)) await schedule(backup);
  return excluded.has(round?.id);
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
    if (!backup?.rows.length || (retry && !backup.error)) return;
    if (!retry && backup.due>Date.now()) return await schedule(backup);
    // A second alarm covers a browser shutdown or interrupted native message.
    await chrome.alarms.create(alarm,{when:Date.now()+retryDelay});
    const result = await chrome.runtime.sendNativeMessage("com.bhavya.z_prac",
      {action:"backup", scores:backup.rows}).catch(()=>null);
    await enqueue(async () => {
      const {backup:current} = await store.get("backup");
      if (result?.ok) {
        const sent = new Set(backup.rows.map(row=>row.id));
        current.rows = current.rows.filter(row=>!sent.has(row.id));
        current.last = Date.now();
        current.due = current.rows.length ? midnight() : null;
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
  if ((game && message.action === "finish") || (local && message.action === "redo")) {
    enqueue(() => updateHistory(message.round)).then(interrupted=>reply({saved:true,interrupted}), () => reply({saved:false}));
    return true;
  }
});
