(() => {
  const $ = id => document.getElementById(id);
  const LEAVE = {
    feestdag: { icon: "🎉", label: "Feestdag" },
    verlof: { icon: "🌴", label: "Verlof" },
    ziekte: { icon: "🤒", label: "Ziekte" },
    onbetaald: { icon: "🚫", label: "Onbetaald" }
  };
  const SYN = {
    vakantie:"verlof",adv:"verlof",verlofdag:"verlof",vakantiedag:"verlof","verlof/adv":"verlof","adv-dag":"verlof",
    ziek:"ziekte",ziektedag:"ziekte",ziekteverlof:"ziekte","ziek-verlof":"ziekte",
    feest:"feestdag",feestdagverlof:"feestdag","feestdag-verlof":"feestdag","wettelijke-feestdag":"feestdag",
    "publieke-feestdag":"feestdag",holiday:"feestdag","onbetaald-verlof":"onbetaald","verlof-zonder-loon":"onbetaald",unpaid:"onbetaald"
  };
  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const parseDate = value => {
    if (!value) return null;
    const s = String(value).slice(0,10);
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) return new Date(+m[1], +m[2]-1, +m[3], 12);
    m = s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (m) return new Date(+m[3], +m[2]-1, +m[1], 12);
    return null;
  };
  const startWeek = date => {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
    d.setDate(d.getDate() - ((d.getDay()+6)%7));
    return d;
  };
  const plusDays = (d,n) => { const x = new Date(d); x.setDate(x.getDate()+n); return x; };
  const normLeave = value => {
    if (!value) return "";
    const key = String(value).trim().toLowerCase().replace(/\s+/g,"-");
    return LEAVE[key] ? key : (SYN[key] || "");
  };
  const time = value => {
    const m = String(value ?? "").match(/(\d{1,2})[:.](\d{2})/);
    return m ? `${pad(+m[1])}:${m[2]}` : "";
  };
  const dateLabel = d => d.toLocaleDateString("nl-BE",{day:"2-digit",month:"2-digit"});
  const dayLabel = d => d.toLocaleDateString("nl-BE",{weekday:"short"});

  let weekOffset = 0;
  let records = [];
  let sourceDate = new Date();
  let reloadTimer = null;
  const weekCache = new Map();

  async function loadSourceDate() {
    const currentFm = await ui.frontmatter.get(ui.context.sourcePath);
    sourceDate = parseDate(currentFm.datum) || new Date();
  }

  async function loadWeek(refreshSource = false) {
    try {
      if (refreshSource) await loadSourceDate();

      const monday = startWeek(plusDays(sourceDate, weekOffset * 7));
      const cacheKey = iso(monday);
      const cached = weekCache.get(cacheKey);
      if (cached) {
        records = cached;
        render();
        return;
      }

      const notes = await ui.vault.listNotes("journal", {
        from: iso(monday),
        to: iso(plusDays(monday, 6)),
        fields: ["datum", "start", "stop", "afwezig"]
      });

      const weekRecords = [];
      for (const note of notes) {
        const date = parseDate(note.date) || parseDate(note.frontmatter.datum) || parseDate(note.name);
        if (!date) continue;
        weekRecords.push({
          iso: iso(date), date, path: note.path, name: note.name,
          start: time(note.frontmatter.start), stop: time(note.frontmatter.stop),
          leave: normLeave(note.frontmatter.afwezig)
        });
      }

      records = weekRecords;
      weekCache.set(cacheKey, weekRecords);
      render();
    } catch (error) {
      $("message").textContent = `Weekview kon niet laden: ${error.message}`;
      ui.ui.resize(130);
    }
  }

  function scheduleReload() {
    weekCache.clear();
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(() => { void loadWeek(true); }, 350);
  }

  function onVaultChange(payload) {
    const path = payload?.path || "";
    const oldPath = payload?.oldPath || "";
    if (path.startsWith("journal/") || oldPath.startsWith("journal/")) scheduleReload();
  }

  async function init() {
    $("message").textContent = "Laden…";
    ui.ui.resize($("app").scrollHeight + 8);

    try {
      for (const name of ["modify", "create", "delete", "rename"]) {
        ui.events.on(name, onVaultChange);
      }
    } catch (error) {
      console.error("Weekview: live updates uit:", error.message);
    }

    const [saved] = await Promise.all([
      ui.state.get("weekOffset").catch(() => null),
      loadSourceDate().catch(() => undefined)
    ]);
    weekOffset = Number.isFinite(saved) ? saved : 0;
    await loadWeek();
  }

  function setWeekOffset(value) {
    weekOffset = value;
    ui.state.set("weekOffset", weekOffset).catch(() => {});
    $("message").textContent = "Laden…";
    void loadWeek();
  }

  function render() {
    const today = new Date();
    const monday = startWeek(plusDays(sourceDate, weekOffset*7));
    const sunday = plusDays(monday,6);
    const byDate = new Map(records.map(r => [r.iso,r]));
    const weekNo = (() => {
      const d = new Date(Date.UTC(monday.getFullYear(),monday.getMonth(),monday.getDate()));
      d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));
      const yearStart = new Date(Date.UTC(d.getUTCFullYear(),0,1));
      return Math.ceil((((d-yearStart)/86400000)+1)/7);
    })();
    $("title").textContent = `W${weekNo} · ${monday.toLocaleDateString("nl-BE",{day:"2-digit",month:"short"})} – ${sunday.toLocaleDateString("nl-BE",{day:"2-digit",month:"short"})}`;
    const grid = $("grid");
    grid.replaceChildren();
    for (let i=0;i<7;i++) {
      const day = plusDays(monday,i), key = iso(day), rec = byDate.get(key);
      const cell = document.createElement("div");
      cell.className = "day" + (i>=5?" weekend":"") + (key===iso(sourceDate)?" anchor":"") + (!rec?" empty":"");
      if (rec) {
        cell.addEventListener("click",()=>ui.navigation.open(rec.path));
      }
      if (key===iso(today) && key!==iso(sourceDate)) {
        const badge=document.createElement("span"); badge.className="badge"; badge.textContent="vandaag"; cell.append(badge);
      }
      if (rec) {
        const isFuture = day > new Date(today.getFullYear(),today.getMonth(),today.getDate(),12);
        const weekend = i>=5;
        const filled = !!(rec.start && rec.stop);
        let icon="", cls="", tip="";
        if (rec.leave && LEAVE[rec.leave]) {
          icon=LEAVE[rec.leave].icon; cls="leave";
          tip=filled?`${LEAVE[rec.leave].label} · gewerkt ${rec.start} → ${rec.stop}`:`${LEAVE[rec.leave].label} — geen uren nodig`;
        } else if (filled) {
          icon="✅"; cls="ok"; tip=`Uren: ${rec.start} → ${rec.stop}`;
        } else if (key===iso(today)) {
          icon=rec.start||rec.stop?"⏳":"⚠️"; cls=rec.start||rec.stop?"dim":"miss";
          tip=rec.start||rec.stop?`Uren vandaag: ${rec.start||"?"} → ${rec.stop||"?"}`:"Uren vandaag nog niet ingevuld";
        } else if (!weekend && !isFuture) {
          icon="⚠️"; cls="miss"; tip=`Uren onvolledig: ${!rec.start?"start":""}${!rec.start&&!rec.stop?" + ":""}${!rec.stop?"stop":""} ontbreekt`;
        }
        if (icon) {
          if (cls === "miss" || cls === "dim") cell.classList.add("attention");
          const hours=document.createElement("span"); hours.className=`hours ${cls}`; hours.textContent=icon; hours.title=tip; cell.append(hours);
          if (tip) cell.title=[cell.title,tip].filter(Boolean).join("\n");
        }
      }
      const dow=document.createElement("div"); dow.className="dow"; dow.textContent=dayLabel(day);
      const date=document.createElement("div"); date.className="date"; date.textContent=dateLabel(day);
      const timeLabel = rec && rec.start && rec.stop
        ? `${rec.start}–${rec.stop}`
        : rec && rec.leave && LEAVE[rec.leave]
          ? LEAVE[rec.leave].label
          : "";
      const timeEl=document.createElement("div"); timeEl.className="time"; timeEl.textContent=timeLabel;
      cell.append(dow,date);
      if (timeLabel) cell.append(timeEl);
      grid.append(cell);
    }
    $("message").textContent="";
    ui.ui.resize($("app").scrollHeight+8);
  }

  $("prev").addEventListener("click",()=>setWeekOffset(weekOffset-1));
  $("next").addEventListener("click",()=>setWeekOffset(weekOffset+1));
  $("today").addEventListener("click",()=>{
    sourceDate = new Date();
    setWeekOffset(0);
  });
  init();
})();
