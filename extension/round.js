// Watch the displayed score. Two consecutive problems can have identical text.
(() => {
  if (location.pathname !== "/game") return;
  const operations = { add: "+", sub: "−", mul: "×", div: "÷" };
  function settings() {
    for (const script of document.querySelectorAll('script[type="module"]')) {
      const raw = script.textContent.match(/\binit\(\s*(\{[^;]*\})\s*\)/);
      if (!raw) continue;
      const s = JSON.parse(raw[1]);
      const range = key => [s[key + "_min"], s[key + "_max"]];
      return {
        seconds: s.duration ?? 120, ops: Object.keys(operations).filter(k => s[k]).map(k => operations[k]),
        ...(s.add || s.sub ? { add: range("add_left"), addRight: range("add_right") } : {}),
        ...(s.mul || s.div ? { factor: range("mul_left"), by: range("mul_right") } : {})
      };
    }
  }

  let round, start, last, previous, stopFocus, selected = false, finished = false;
  let input = ZPrac.entry();
  function readQuestion(game) {
    const m = game.querySelector(".problem")?.textContent.trim().match(/^(-?\d+)\s*([+\-–−×÷])\s*(-?\d+)$/);
    return m && { a: +m[1], op: m[2].replace(/[-–]/, "−"), b: +m[3] };
  }
  const elapsed = () => Math.min(round.settings.seconds * 1000, Math.round(performance.now() - start));
  const active = target => round && previous && !finished && target.matches("#game .answer");
  document.addEventListener("beforeinput", event => {
    if (active(event.target)) selected = event.target.selectionStart !== event.target.selectionEnd;
  }, true);
  // Capture before the game clears the field on a correct answer.
  document.addEventListener("input", event => {
    if (!active(event.target)) return;
    ZPrac.record(input, previous, event.target.value, elapsed()-last, event.inputType, selected);
    selected = false;
  }, true);

  async function result(end) {
    const saved = await chrome.runtime.sendMessage({ action:"finish", round }).catch(() => null);
    const host = document.createElement("div");
    const panel = host.attachShadow({mode:"closed"});
    const style = document.createElement("style");
    style.textContent = `:host { display:flex; justify-content:center; flex-wrap:wrap; gap:8px;
      margin:14px auto 4px; color:#162749; font:14px system-ui,sans-serif; }
      button { cursor:pointer; border:1px solid #bcc9e0; border-radius:8px; background:white;
        color:#163fbe; padding:9px 15px; font:600 14px system-ui,sans-serif; }
      button:first-of-type { background:#204fe0; border-color:#204fe0; color:white }
      button.toggle { color:#853c13; background:transparent; border-color:transparent }
      button:hover { filter:brightness(.94) } button:focus-visible { outline:3px solid #172344; outline-offset:2px }`;
    panel.append(style);
    function button(text, redo) {
      const node = document.createElement("button");
      node.type = "button";
      node.textContent = text;
      node.onclick = event => {
        if (event.isTrusted) chrome.runtime.sendMessage({ action:"review", id:round.id, redo });
      };
      panel.append(node);
    }
    if (saved?.saved) {
      const note = document.createElement("span");
      note.setAttribute("role","status");
      note.style.cssText = "flex-basis:100%; text-align:center";
      panel.append(note);
      button("Review round",false);
      const count = round.splits.filter(ZPrac.missed).length;
      if (count) button("Redo mistakes (" + count + ")",true);
      if (saved.interrupted) note.textContent="Below 20 · Excluded from stats and GitHub";
      else {
        const toggle=document.createElement("button");
        toggle.className="toggle";
        toggle.type="button";
        let manual;
        function show(state) {
          manual=!!state.manual;
          note.textContent=manual ? "Excluded · GitHub updates on daily sync" : state.hint;
          toggle.textContent=manual ? "Restore round" : "Exclude round";
        }
        show(saved);
        toggle.onclick=async event=>{
          if (!event.isTrusted) return;
          toggle.disabled=true;
          const result=await chrome.runtime.sendMessage({action:"exclude",id:round.id,exclude:!manual}).catch(()=>null);
          if (result?.ok) show(result);
          else note.textContent="Couldn’t update this round. Open Z-Prac to try again.";
          toggle.disabled=false;
        };
        panel.append(toggle);
      }
    } else {
      const retry = document.createElement("button");
      retry.textContent = "Save failed · Retry";
      retry.onclick = () => { host.remove(); result(end); };
      panel.append(retry);
    }
    end.append(host);
  }

  const observer = new MutationObserver(() => {
    const game = document.querySelector("#game");
    const shown = game?.querySelector(".problem")?.textContent.trim();
    if (!shown) return;
    const score = Number(game.querySelector(".correct")?.textContent.match(/\d+/)?.[0]);
    if (!Number.isInteger(score)) return;
    if (!round) {
      const setup = settings();
      if (!setup) return;
      start = performance.now();
      last = 0;
      previous = readQuestion(game);
      round = { id: crypto.randomUUID(), started: Date.now(), settings: setup, score: 0, splits: [] };
      round.day = ZPrac.localDay(round.started);
      stopFocus = ZPrac.trackFocus(elapsed);
    }
    const limit = round.settings.seconds * 1000;
    if (score > round.score) {
      const now = elapsed();
      if (previous && score === round.score + 1)
        round.splits.push(ZPrac.split(previous, input, now - last, true));
      previous = readQuestion(game);
      input = ZPrac.entry();
      last = now;
      round.score = score;
    }
    // The input is disabled at expiry, before the result screen's network request.
    const left = game.querySelector(".left")?.textContent.match(/(-?\d+)\s*$/);
    const expired = game.querySelector(".answer")?.disabled && left && +left[1] <= 0;
    const end = game.querySelector(".end");
    if (finished || (!expired && end?.style.display !== "block")) return;
    finished = true;
    // Anchor to the configured timer and subtract only measured time away.
    const endTime = elapsed();
    round.activeMs = limit - (endTime - stopFocus(endTime));
    observer.disconnect();
    if (previous && last < limit)
      round.splits.push(ZPrac.split(previous, input, limit - last, false));
    void result(end);
  });
  observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ["style", "disabled"] });
})();
