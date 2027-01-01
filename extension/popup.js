const el = id => document.getElementById(id);
const { profile, pace, matching, averages } = ZPrac;

function backupStatus(backup) {
  const removed=backup?.removals?.length || 0;
  const count = (backup?.rows.length ?? 0) + removed;
  const n = count + (removed ? (count===1?" change":" changes") : (count===1 ? " score" : " scores"));
  const stamp = ms => new Date(ms).toLocaleString(undefined,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
  const status = el("backup");
  el("retry").hidden = !backup?.error;
  status.classList.toggle("error",!!backup?.error);
  if (backup?.error) status.textContent = n+" queued. "+backup.error+" Retrying automatically.";
  else if (count) status.textContent = n + (backup.due<=Date.now() ? " ready to back up" : " queued · "+stamp(backup.due));
  else status.textContent = backup?.last ? "Up to date · "+stamp(backup.last) : "Waiting for a timed score";
}

el("retry").onclick = async () => {
  el("retry").disabled = true;
  el("backup").textContent = "Retrying backup…";
  try { await chrome.runtime.sendMessage({action:"retryBackup"}); }
  finally {
    el("retry").disabled = false;
    backupStatus((await chrome.storage.local.get("backup")).backup);
  }
};

async function render() {
  const {history=[],backup,practice={}}=await chrome.storage.local.get(["history","backup","practice"]);
  backupStatus(backup);
  const today=ZPrac.localDay(), goal=practice.minutes || 40;
  const summary=Training.total(history,today,practice.includeRedos);
  el("training").hidden=false;
  el("active").textContent=Training.duration(summary.ms);
  el("minutesGoal").textContent="/ "+goal+" min";
  el("roundsToday").textContent=summary.count+(summary.count===1?" round":" rounds");
  el("dailyFill").style.width=Math.min(100,summary.ms/600/goal)+"%";
  const session=Training.sessions(history.filter(r=>Training.day(r)===today)).at(-1) || [];
  const cue=Training.signal(session), lastRound=session.at(-1);
  const expired=lastRound && Date.now()-lastRound.started-lastRound.settings.seconds*1000>=600000;
  el("signal").textContent=expired ? "Last session · "+Training.pastTitle[cue.kind] : cue.kind==="empty" ?
    "Open your daily plan and practice log" : cue.kind==="dip" || cue.kind==="flat" ? cue.detail :
    cue.title+" · "+Training.duration(summary.standard)+" in 120s rounds";
  const latest = history.find(r => !r.redo);
  el("loading").hidden = true;
  el("empty").hidden = !!latest;
  el("result").hidden = !latest;
  if (!latest) return;
  const rounds = matching(history, latest.settings);
  const last = rounds.slice(-12);
  const best = rounds.reduce((best,r) => Math.max(best,r.score),0);
  el("score").textContent = latest.score;
  el("best").textContent = best;
  el("profile").textContent = profile(latest.settings);
  el("pace").textContent = pace(latest);
  el("trend").hidden = last.length < 2;
  el("trend").setAttribute("aria-label", "Explore progress. Scores, oldest first. " + last.map(r => r.score).join(", "));
  el("trend").replaceChildren(...last.map(r => {
    const bar = document.createElement("i");
    bar.style.height = Math.max(3, r.score * 100 / (best || 1)) + "%";
    bar.title = r.score + " solved";
    return bar;
  }));
  const avg = averages(rounds).at(-1);
  el("caption").textContent = last.length === 1 ? "First round with these settings" :
    "Last " + last.length + " matching rounds" + (avg === null ? "" : " · 10-round avg. " + avg.toFixed(1));
  const link = "review.html?id=" + latest.id;
  el("review").href = link;
  el("redo").hidden = !latest.misses;
  el("redo").href = link + "&redo=1";
  el("redo").textContent = "Redo mistakes (" + latest.misses + ")";
  el("play").classList.toggle("primary", !latest.misses);
}
chrome.storage.onChanged.addListener(changes => {
  if (changes.history || changes.practice) render();
  else if (changes.backup) backupStatus(changes.backup.newValue);
});
render().catch(() => { el("loading").textContent = "Couldn’t read history. Reopen Z-Prac to retry."; });
