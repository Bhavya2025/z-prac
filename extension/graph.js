// A native slider exposes the same data as the graph to touch and keyboard users.
function lineGraph(container, { values, comparison, selected, title, axis, format, read,
  floor = false, whole = false, stepped = false, percent = false, guide = null }) {
  const count = values.length;
  const low = values.reduce((n,v) => v == null ? n : Math.min(n,v),Infinity);
  if (low === Infinity) {
    container.textContent = "No complete solve data for this metric yet.";
    return;
  }
  let min = floor ? 0 : low, max = low;
  for (const list of [values, comparison]) {
    for (const n of list) if (n != null) { min = Math.min(min,n); max = Math.max(max,n); }
  }
  if (max === min) {
    min = 0;
    if (guide != null) max = Math.max(max,guide);
  }
  const raw = Math.max((max-min)/4, percent || whole ? 1 : 0.01);
  const power = 10**Math.floor(Math.log10(raw));
  const step = [1,1.5,2,2.5,3,4,5,6,8,10,15].map(n=>n*power)
    .find(n => n>=raw && (!whole || Number.isInteger(n)) && (Math.floor(min/n)+4)*n>=max-1e-9);
  min = Math.floor(min/step)*step;
  max = min+4*step;
  if (percent && max > 100) {
    max = 100;
    min = Math.max(0,100-4*step);
  }
  const x = i => count === 1 ? 50 : 100*i/(count-1);
  const y = v => 100*(max-v)/(max-min);
  function part(tag,cls,parent,text) {
    const n = document.createElement(tag);
    n.className = cls;
    if (text != null) n.textContent = text;
    parent.append(n);
    return n;
  }
  container.replaceChildren();
  const plot = part("div","line-plot",container);
  for (let i=0;i<=4;i++) {
    const grid = part("div","gridline",plot);
    grid.style.bottom = (i*25)+"%";
    part("span","",grid,format(min+(max-min)*i/4));
  }
  const svg = document.createElementNS("http://www.w3.org/2000/svg","svg");
  svg.setAttribute("viewBox","0 0 100 100");
  svg.setAttribute("preserveAspectRatio","none");
  svg.setAttribute("aria-hidden","true");
  plot.append(svg);
  function path(d,cls) {
    const n = document.createElementNS(svg.namespaceURI,"path");
    n.setAttribute("d",d);
    n.setAttribute("class",cls);
    svg.append(n);
  }
  function dot(cls) {
    const d = part("i","point "+cls,plot);
    d.setAttribute("aria-hidden","true");
    return d;
  }
  function position(d, i, value) {
    d.hidden = value == null;
    if (!d.hidden) {
      d.style.left = x(i)+"%";
      d.style.top = y(value)+"%";
    }
  }
  for (const [series,cls] of [[values,"main-line"],[comparison,"compare-line"]]) {
    const d = series.map((v,i) => {
      if (v == null) return "";
      const px=x(i).toFixed(4), py=y(v).toFixed(4);
      if (series[i-1] == null) return "M"+px+" "+py;
      return stepped && series === values ? "H"+px+"V"+py : "L"+px+" "+py;
    }).join("");
    if (!d) continue;
    if (series === values && count > 1 && !values.includes(null)) path(d+"L100 100H0Z","shade");
    path(d,cls);
    series.forEach((n,i) => {
      if (n == null) return;
      if ((series === values && !stepped && count <= 65) || (series[i-1] == null && series[i+1] == null))
        position(dot(cls),i,n);
    });
  }
  if (guide != null && guide >= min && guide <= max) {
    const rule = part("div","goal-rule",plot);
    rule.style.top = y(guide)+"%";
    part("span","",rule,"Goal "+guide);
  }
  const ticks = Math.min(count-1,6);
  for (let j=0;j<=ticks;j++) {
    const i = ticks ? Math.round(j*(count-1)/ticks) : 0;
    const tick = part("span","tick",plot,axis(i));
    tick.style.left = x(i)+"%";
    if (ticks && (j===0 || j===ticks)) tick.style.transform = j ? "translateX(-100%)" : "none";
    else if (ticks>3 && j%2) tick.classList.add("extra");
  }
  const marker = part("div","crosshair",plot);
  const first = dot("current main-line"), second = dot("current compare-line");
  const slider = part("input","line-control",plot);
  slider.type = "range";
  slider.min = 0;
  slider.max = count-1;
  slider.setAttribute("aria-label",title);
  slider.disabled = count === 1;
  const badge = part("span","bubble",plot);
  let index;
  function choose(i) {
    i = Math.min(count-1,Math.max(0,i));
    if (i === index) return;
    index = i;
    slider.value = i;
    const value = values[i];
    marker.style.left = x(i)+"%";
    position(first,i,value);
    position(second,i,comparison[i]);
    badge.style.left = "clamp(28px, "+x(i)+"%, 100% - 28px)";
    badge.style.top = (value == null ? 50 : y(value))+"%";
    badge.textContent = value == null ? "—" : format(value);
    slider.setAttribute("aria-valuetext",read(i,value,comparison[i]));
  }
  // Clicking pins a reading so moving toward View round keeps the selected point.
  let pinned = false;
  slider.oninput = () => { pinned = true; choose(+slider.value); };
  slider.onpointerdown = () => { pinned = true; };
  slider.onpointerenter = () => { pinned = false; };
  slider.onpointermove = e => {
    if (!pinned && e.pointerType === "mouse" && !e.buttons) choose(Math.round(e.offsetX/slider.clientWidth*(count-1)));
  };
  choose(selected);
}
