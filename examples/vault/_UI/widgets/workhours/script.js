(() => {
  const $ = id => document.getElementById(id);
  const LEAVE = {
    feestdag:{icon:"🎉",label:"Feestdag"},
    verlof:{icon:"🌴",label:"Verlof / ADV"},
    ziekte:{icon:"🤒",label:"Ziekte"},
    onbetaald:{icon:"🚫",label:"Onbetaald verlof"}
  };
  const SYN = {
    vakantie:"verlof",adv:"verlof",verlofdag:"verlof",vakantiedag:"verlof","verlof/adv":"verlof","adv-dag":"verlof",
    ziek:"ziekte",ziektedag:"ziekte",ziekteverlof:"ziekte","ziek-verlof":"ziekte",
    feest:"feestdag",feestdagverlof:"feestdag","feestdag-verlof":"feestdag","wettelijke-feestdag":"feestdag",
    "publieke-feestdag":"feestdag",holiday:"feestdag","onbetaald-verlof":"onbetaald","verlof-zonder-loon":"onbetaald",unpaid:"onbetaald"
  };
  const NO_HOURS = new Set(["ziekte","onbetaald"]);
  const normTime = value => {
    const m=String(value??"").match(/(\d{1,2})[:.](\d{2})/);
    if(!m) return "";
    const h=+m[1], min=+m[2];
    if(h<0||h>23||min<0||min>59) return "";
    return `${String(h).padStart(2,"0")}:${String(min).padStart(2,"0")}`;
  };
  const minutes = value => { const m=String(value||"").match(/^(\d{2}):(\d{2})$/); return m?+m[1]*60 + +m[2]:null; };
  const normLeave = value => {
    if(!value) return "";
    const key=String(value).trim().toLowerCase().replace(/\s+/g,"-");
    return LEAVE[key]?key:(SYN[key]||"");
  };
  const todayIso = () => {
    const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  };
  const parseDate = value => {
    if(!value) return null;
    let s=String(value).slice(0,10), m=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if(m) return new Date(+m[1],+m[2]-1,+m[3],12);
    m=s.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if(m) return new Date(+m[3],+m[2]-1,+m[1],12);
    return null;
  };
  const nowTime = () => { const d=new Date(); return `${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`; };

  let start="", stop="", leave="", collapsed=false, isFuture=false, suppressWarn=false;
  const sourcePath=ui.context.sourcePath;
  const chipButtons={};
  const STATE_KEY = "collapsed";

  function persistCollapsed() {
    ui.state.set(STATE_KEY, collapsed).catch(() => {});
  }

  async function save(patch) {
    $("message").textContent="Opslaan…";
    try {
      await ui.frontmatter.update(sourcePath,patch);
      $("message").textContent="Opgeslagen";
      update();
    } catch(error) {
      $("message").textContent=`Opslaan mislukt: ${error.message}`;
    }
  }
  async function commit(key,value) {
    if(isFuture || (leave && NO_HOURS.has(leave))) return;
    const normalized=value?normTime(value):"";
    if(value && !normalized) { $("message").textContent="Ongeldig tijdstip."; return; }
    if(key==="start") start=normalized; else stop=normalized;
    if(start&&stop){ collapsed=true; persistCollapsed(); }
    else if(!suppressWarn){ collapsed=false; persistCollapsed(); }
    await save({[key]:normalized||null});
  }
  async function setLeave(value) {
    leave=value===leave?"":value;
    if(leave){ collapsed=true; persistCollapsed(); }
    await save({afwezig:leave||null});
    update();
  }
  function addChips() {
    for(const [key,meta] of Object.entries(LEAVE)) {
      const b=document.createElement("button");
      b.type="button"; b.className="chip"; b.textContent=`${meta.icon} ${meta.label}`;
      b.addEventListener("click",()=>setLeave(key));
      chipButtons[key]=b; $("leaveChips").append(b);
    }
    const clear=document.createElement("button");
    clear.type="button"; clear.className="chip"; clear.textContent="— geen";
    clear.addEventListener("click",()=>setLeave(""));
    chipButtons[""]=clear; $("leaveChips").append(clear);
  }
  function setDisabled() {
    const forbidden=isFuture||(leave&&NO_HOURS.has(leave));
    $("start").disabled=forbidden; $("stop").disabled=forbidden;
    $("startNow").disabled=forbidden; $("stopNow").disabled=forbidden;
    $("clearStart").disabled=isFuture; $("clearStop").disabled=isFuture;
    for(const b of Object.values(chipButtons)) b.disabled=isFuture;
  }
  function update() {
    const complete=!!(start&&stop), forbidden=!!(leave&&NO_HOURS.has(leave));
    for(const [key,b] of Object.entries(chipButtons)) b.classList.toggle("active",key===(leave||""));
    setDisabled();
    const banner=$("banner"), icon=$("bannerIcon"), text=$("bannerText");
    banner.className="wu-banner";
    if(forbidden) {
      banner.classList.add("muted"); icon.textContent=LEAVE[leave].icon;
      text.textContent=LEAVE[leave].label+" — geen urenregistratie"+((start||stop)?" · start/stop worden genegeerd":"");
    } else if(!complete && suppressWarn) {
      banner.classList.add("muted"); icon.textContent=leave?LEAVE[leave].icon:"ℹ️";
      text.textContent=leave?`${LEAVE[leave].label} — geen uren nodig`:"Geen urenregistratie nodig voor deze datum";
    } else if(!complete) {
      banner.classList.add("bad"); icon.textContent="⚠️";
      text.textContent=`Nog niet ingevuld: ${[!start?"START":null,!stop?"STOP":null].filter(Boolean).join(" + ")} — uren nog aan te vullen`;
    } else {
      let mins=minutes(stop)-minutes(start), night=false;
      if(mins<0){mins+=1440;night=true;}
      banner.classList.add("good"); icon.textContent="✅";
      text.textContent=`${start} → ${stop} · ${Math.floor(mins/60)} u ${String(mins%60).padStart(2,"0")} min${night?" (nacht)":""}${leave?" · "+LEAVE[leave].icon+" "+LEAVE[leave].label:""}`;
    }
    const canToggle=complete||suppressWarn||!!leave;
    banner.classList.toggle("can-toggle",canToggle);
    $("toggle").textContent=canToggle?(collapsed?"✎":"▴"):"";
    $("timeRow").hidden=collapsed;
    $("leaveField").hidden=collapsed;
    ui.ui.resize($("app").scrollHeight+8);
  }

  function bindTime(key) {
    const input=$(key);
    input.addEventListener("change",()=>commit(key,input.value));
    input.addEventListener("blur",()=>{ if(input.value!== (key==="start"?start:stop)) commit(key,input.value); });
    $(`${key}Now`).addEventListener("click",()=>{input.value=nowTime();commit(key,input.value);});
    $(`clear${key[0].toUpperCase()+key.slice(1)}`).addEventListener("click",()=>{input.value="";commit(key,"");});
  }

  async function init() {
    addChips(); bindTime("start"); bindTime("stop");
    try {
      const fm=await ui.frontmatter.get(sourcePath);
      start=normTime(fm.start); stop=normTime(fm.stop); leave=normLeave(fm.afwezig);
      const noteDate=parseDate(fm.datum);
      const today=parseDate(todayIso());
      isFuture=!!(noteDate&&noteDate>today);
      const weekend=!!(noteDate&&(noteDate.getDay()===0||noteDate.getDay()===6));
      const tooOld=!!(noteDate&&((today-noteDate)/86400000)>7);
      suppressWarn=isFuture||weekend||tooOld||!!leave;
      collapsed=!!(start&&stop)||suppressWarn;
      try {
        const savedCollapsed=await ui.state.get(STATE_KEY);
        if(typeof savedCollapsed==="boolean") collapsed=savedCollapsed;
      } catch {}
      $("start").value=start; $("stop").value=stop;
      update();
    } catch(error) {
      $("message").textContent=`Werkuren konden niet laden: ${error.message}`;
      ui.ui.resize(150);
    }
  }
  $("banner").addEventListener("click",()=>{
    if(start&&stop||suppressWarn||leave){collapsed=!collapsed;persistCollapsed();update();}
  });
  $("banner").addEventListener("keydown",e=>{
    if((e.key==="Enter"||e.key===" ")&&(start&&stop||suppressWarn||leave)){e.preventDefault();collapsed=!collapsed;persistCollapsed();update();}
  });
  init();
})();
