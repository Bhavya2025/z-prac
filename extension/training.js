// All calculations use counted rounds. Excluded games live outside history.
const Training = (() => {
  const day = row => row.day || ZPrac.localDay(row.started);
  const mean = a => a.reduce((s,x)=>s+x,0)/a.length;
  const median = a => {
    const s = [...a].sort((a,b)=>a-b);
    return (s[Math.floor((s.length-1)/2)]+s[Math.floor(s.length/2)])/2;
  };
  function shift(date,offset) {
    const d = new Date(date+"T12:00:00");
    d.setDate(d.getDate()+offset);
    return ZPrac.localDay(d.getTime());
  }
  function active(r) {
    const duration = r.redo ? r.elapsed : r.settings.seconds*1000;
    return Math.min(duration,r.activeMs ?? duration);
  }
  function away(r) {
    if (r.redo || r.activeMs==null) return 0;
    const gap = r.settings.seconds*1000-active(r);
    return gap>=3000 ? Math.round(gap/1000) : 0;
  }
  function flag(r) {
    if (away(r)) return away(r)+"s away";
    if (!r.redo && r.longestMs>=Math.max(12000,3000*r.settings.seconds/r.score))
      return Math.round(r.longestMs/1000)+"s on one question";
    return "";
  }
  function duration(ms) {
    const s = Math.floor(ms/1000);
    if (s<60) return s ? s+"s" : "0m";
    return Math.floor(s/60)+"m"+(s%60 ? " "+(s%60)+"s" : "");
  }
  function total(rows,date,includeRedos=true) {
    let standard=0, timed=0, drills=0, estimated=0, count=0;
    for (const r of rows) {
      if (day(r)!==date) continue;
      if (r.activeMs==null && (!r.redo || includeRedos)) estimated++;
      if (r.redo) drills+=active(r);
      else {
        timed+=active(r);
        count++;
        if (r.settings.seconds===120) standard+=active(r);
      }
    }
    return {standard,timed,drills,estimated,count,ms:timed+(includeRedos?drills:0)};
  }

  // A break of ten minutes, a new calendar day or different settings resets the comparison.
  function sessions(history) {
    const groups=[];
    let prev;
    for (const r of history.filter(r=>!r.redo).sort((a,b)=>a.started-b.started)) {
      if (!prev || day(r)!==day(prev) || ZPrac.setup(r.settings)!==ZPrac.setup(prev.settings)
          || r.started-prev.started-prev.settings.seconds*1000>=600000) groups.push([]);
      groups.at(-1).push(r);
      prev=r;
    }
    return groups;
  }

  function matchingSessions(rows,settings,date) {
    const start=shift(date,-27), key=ZPrac.setup(settings);
    return sessions(rows.filter(r=>day(r)>=start && day(r)<=date))
      .filter(s=>ZPrac.setup(s[0].settings)===key);
  }

  const dropped=(a,b)=>a-b>=Math.max(2,a*0.1);
  const pastTitle={dip:"Pace dipped",flat:"Level finish",up:"Pace improved",steady:"Steady finish",early:"Short session"};
  function signal(rows) {
    const n=rows.length;
    if (!n) return {kind:"empty",title:"Ready to start",detail:"Play six rounds on the same settings for a pace check."};
    if (n<6) return {kind:"early",title:"Warming up",detail:(6-n)+" more matching "+(n===5?"round":"rounds")+" for a pace check."};
    const scores=rows.slice(-9).map(r=>r.score);
    const prev=median(scores.slice(-6,-3)), last=median(scores.slice(-3));
    const stats={prev,last};
    if (dropped(prev,last)) return {...stats,kind:"dip",title:"Pace is down",detail:"Try a 10-minute break, then check your pace again."};
    if (last-prev>=Math.max(2,prev*0.1)) return {...stats,kind:"up",title:"Picking up",detail:"Your last three rounds are faster. Keep the same settings."};
    if (n>=9) {
      const blocks=[median(scores.slice(0,3)),prev,last];
      if (Math.max(...blocks)-Math.min(...blocks)<=Math.max(1,0.05*prev))
        return {...stats,kind:"flat",title:"Pace has leveled off",detail:"Three blocks at a similar pace. Try a short drill or take a break."};
    }
    return {...stats,kind:"steady",title:"Holding steady",detail:"No clear slowdown across the last six rounds."};
  }

  // Estimate the typical point of decline from sessions that reached each
  // block. Compare each with its own opening, so skill changes are less influential.
  function pattern(groups) {
    const blocks=[];
    for (const rows of groups) {
      if (rows.length<6) continue;
      const base=median(rows.slice(0,3).map(r=>r.score));
      for (let i=3; i+3<=rows.length; i+=3) {
        const current=median(rows.slice(i,i+3).map(r=>r.score));
        const block=blocks[i/3-1] ??= {end:(i+3)*rows[0].settings.seconds/60,down:0,changes:[]};
        if (dropped(base,current)) block.down++;
        block.changes.push(current-base);
      }
    }
    const points=blocks.map(b=>({end:b.end,down:b.down,count:b.changes.length,change:median(b.changes)}));
    return {points,dip:points.find(p=>p.count>=5 && p.down/p.count>=0.6)};
  }

  // First three against the first three on the next calendar day, matching settings only.
  function carry(rows) {
    const buckets=["<20","20–39","40–59","60+"].map(label=>({label,changes:[]}));
    const days=new Map();
    for (const r of rows) {
      const date=day(r);
      if (!days.has(date)) days.set(date,[]);
      days.get(date).push(r);
    }
    const start=rounds=>mean(rounds.slice(0,3).map(r=>r.score));
    for (const [date,list] of days) {
      const next=days.get(shift(date,1));
      if (list.length<3 || !next || next.length<3) continue;
      const ms=list.reduce((sum,r)=>sum+active(r),0);
      buckets[Math.min(3,Math.floor(ms/1200000))].changes.push(start(next)-start(list));
    }
    return buckets.map(({label,changes})=>({label,count:changes.length,change:changes.length?mean(changes):null}));
  }

  function targets(rows,items,goalMs,redos=[]) {
    const keyOf=q=>[q.a,q.op,q.b].join("|");
    const done=new Set();
    for (const {id} of redos) {
      for (const q of items["questions:"+id] || []) if (q.solved && !ZPrac.missed(q)) done.add(keyOf(q));
    }
    const byQuestion=new Map();
    for (const {id} of rows) {
      for (const [i,q] of (items["questions:"+id] || []).entries()) {
        if (!q.solved || (!ZPrac.missed(q) && q.ms<=goalMs)) continue;
        const key=keyOf(q);
        if (done.has(key)) continue;
        const prev=byQuestion.get(key), miss=ZPrac.missed(q);
        if (!prev || (miss && !prev.miss) || (miss===prev.miss && q.ms>prev.q.ms))
          byQuestion.set(key,{q,id,i,miss});
      }
    }
    const list=[...byQuestion.values()].sort((a,b)=>Number(b.miss)-Number(a.miss) || b.q.ms-a.q.ms);
    const slow=list.filter(p=>!p.miss).slice(0,3);
    return [...new Set([...list.slice(0,5),...slow,...list])].slice(0,8);
  }
  // Work a real problem by rounding one operand, then compensating.
  function hint(q) {
    const {a,op,b}=q, result=ZPrac.answer(q);
    const ten=n=>Math.round(n/10)*10;
    if (a<=0 || b<=0 || !Number.isSafeInteger(result))
      return "Say the result before typing it. Check it with the inverse operation.";
    if (op==="÷") {
      const part=Math.floor(result/10)*10;
      if (!part || part===result) return "Check with multiplication. "+b+" × "+result+" gives "+a+".";
      return "Start with "+b+" × "+part+" = "+b*part+". The remaining "+(a-b*part)+" adds "+(result-part)+" more groups.";
    }
    if (op==="×") {
      const x=Math.min(a,b), y=Math.max(a,b), base=ten(y);
      if (!base || base===y) return "Check with division. "+result+" ÷ "+x+" gives "+y+".";
      return "Use "+x+" × "+base+" = "+x*base+", then "+(base>y?"subtract ":"add ")+x*Math.abs(y-base)+".";
    }
    const base=ten(b);
    if (!base || base===b) return "Check in reverse. "+result+(op==="+"?" − ":" + ")+b+" gives "+a+".";
    const approx=op==="+" ? a+base : a-base;
    return "Round "+b+" to "+base+". That gives "+approx+", then "+(approx>result?"subtract ":"add ")+Math.abs(result-approx)+".";
  }
  return {day,shift,active,flag,duration,total,sessions,matchingSessions,signal,pastTitle,pattern,carry,targets,median,hint};
})();
