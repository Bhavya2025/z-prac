const Insights = (() => {
  const goal = (settings, saved) => saved || settings.seconds/2;
  const goalKey = settings => "goal:" + ZPrac.setup(settings);
  const mean = values => values.reduce((n,v) => n+v,0)/values.length;
  function spread(values) {
    if (values.length < 2) return null;
    const avg = mean(values);
    return Math.sqrt(mean(values.map(v => (v-avg)**2)));
  }

  // Compare rounds equally. A missing measurement leaves a gap, never a zero.
  function series(rounds, metric) {
    const values = rounds.map(r => {
      if (metric === "score") return r.score;
      if (metric === "mistakes") return r.misses;
      if (!r.measured || r.measured !== r.score) return null;
      return metric === "time" ? r.solvedMs/r.measured/1000 : (r.measured-r.corrected)*100/r.measured;
    });
    const rolling = values.map((value,i) => {
      if (i < 9) return null;
      const ten = values.slice(i-9,i+1);
      return ten.includes(null) ? null : mean(ten);
    });
    return { values, rolling };
  }

  function pace(splits, seconds) {
    let elapsed = 0, score = 0;
    const scores = Array(seconds+1).fill(0);
    for (const q of splits) {
      elapsed += q.ms;
      if (q.solved) scores[Math.ceil(elapsed/1000)]++;
    }
    return scores.map(n => score+=n);
  }

  function breakdown() {
    return { ops:{}, steps:{first:0, typing:0, recovery:0, count:0}, hard:new Map() };
  }

  // The intervals are disjoint. A question with no recorded attempts in an
  // older game still contributes to per-operation speed, but not inferred costs.
  function addRound(stats,id,splits) {
    const {ops,steps,hard} = stats;
    for (const [i,q] of splits.entries()) {
      if (!q.solved) continue;
      const op = ops[q.op] ??= {count:0, ms:0, corrected:0, after:0, timed:0};
      op.count++;
      op.ms += q.ms;
      if (q.corrected) op.corrected++;
      const first = q.attempts?.find(a => a.kind !== "partial");
      if (q.corrected && !first) continue;
      const after = first ? q.ms-first.ms : 0;
      op.timed++;
      op.after += after;
      if (first) {
        const key = [q.a,q.op,q.b].join("|");
        const previous = hard.get(key);
        if (!previous || previous.after < after) hard.set(key,{id,i,q,after});
      }
      if (q.firstKeyMs == null) continue;
      steps.first += q.firstKeyMs;
      steps.typing += q.ms-after-q.firstKeyMs;
      steps.recovery += after;
      steps.count++;
    }
  }
  return {goal,goalKey,mean,spread,series,pace,breakdown,addRound};
})();
