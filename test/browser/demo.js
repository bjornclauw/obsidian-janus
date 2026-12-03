/* Live diagnostic demo for Janus's live DOM adoption. Not a product screen. */
(async () => {
  "use strict";

  const NOTE = `# Note

\`\`\`janus
vertical-cards
card1: {"title":"One","text":"first","width":50}
card2: {"title":"Two","text":"second","width":50}
\`\`\`

Below the block
`;

  const fixture = "widgets/vertical-cards";
  const widgetRoot = "Janus/widgets/vertical-cards";
  const slot = document.getElementById("slot");
  const order = document.getElementById("order");
  const warning = document.getElementById("gap-warning");
  const after = document.getElementById("after");
  const logEl = document.getElementById("log");
  const status = {
    focus: document.getElementById("focus"),
    selection: document.getElementById("selection"),
    scroll: document.getElementById("scroll"),
    host: document.getElementById("host"),
    runs: document.getElementById("runs"),
    empty: document.getElementById("empty"),
    below: document.getElementById("below")
  };

  function log(message) {
    const item = document.createElement("li");
    item.textContent = `${new Date().toLocaleTimeString()}  ${message}`;
    logEl.prepend(item);
    while (logEl.children.length > 80) logEl.lastElementChild.remove();
  }

  const traceToggle = document.getElementById("trace");
  try {
    traceToggle.checked = window.localStorage.getItem("janus-trace") === "1";
  } catch {
    // Storage is unavailable; leave the trace off.
  }
  traceToggle.addEventListener("change", () => {
    const on = traceToggle.checked;
    try {
      window.localStorage.setItem("janus-trace", on ? "1" : "0");
    } catch {
      // Storage is unavailable; the renderer stays off.
    }
    log(on ? "render-order trace on; open the console for [janus-trace]" : "render-order trace off");
  });

  window.addEventListener("error", event => log(`error: ${event.message}`));
  window.addEventListener("unhandledrejection", event => log(`error: ${event.reason?.message ?? event.reason}`));

  try {
    const urls = ["index.html", "style.css", "script.js"].map(name => `/${fixture}/${name}`);
    const [indexHtml, styleCss, scriptJs] = await Promise.all(urls.map(url =>
      fetch(url).then(response => {
        if (!response.ok) throw new Error(`${url}: ${response.status}`);
        return response.text();
      })
    ));

    function mkEl(tag, options) {
      options = typeof options === "string" ? { cls: options } : (options || {});
      const element = document.createElement(tag);
      if (options.cls) element.className = Array.isArray(options.cls) ? options.cls.join(" ") : options.cls;
      if (options.text) element.textContent = options.text;
      if (options.attr) for (const [key, value] of Object.entries(options.attr)) element.setAttribute(key, value);
      return element;
    }

    Object.assign(HTMLElement.prototype, {
      createEl(tag, options) { const element = mkEl(tag, options); this.append(element); return element; },
      createDiv(options) { return this.createEl("div", options); },
      createSpan(options) { return this.createEl("span", options); },
      setText(text) { this.textContent = text; },
      empty() { this.replaceChildren(); },
      addClass(name) { this.classList.add(name); },
      removeClass(name) { this.classList.remove(name); }
    });

    // Count the renderer's widget-script runner without changing the renderer.
    window.runs = 0;
    const NativeFunction = window.Function;
    window.Function = new Proxy(NativeFunction, {
      construct(target, args, newTarget) {
        if (args.length === 6) window.runs++;
        return Reflect.construct(target, args, newTarget);
      }
    });

    const note = { path: "note.md", extension: "md", content: NOTE, stat: { size: 1, mtime: 1, ctime: 1 } };
    const widgetFile = (name, content) => ({
      path: `${widgetRoot}/${name}`,
      extension: name.split(".").pop(),
      content,
      stat: { size: content.length, mtime: 1, ctime: 1 }
    });
    const all = [
      note,
      widgetFile("index.html", indexHtml),
      widgetFile("style.css", styleCss),
      widgetFile("script.js", scriptJs)
    ];

    const vault = new (class {
      constructor() { this.refs = []; }
      on(name, handler) { const ref = { name, handler, emitter: this }; this.refs.push(ref); return ref; }
      offref(ref) { this.refs = this.refs.filter(item => item !== ref); }
      getAbstractFileByPath(filePath) { return all.find(file => file.path === filePath) || null; }
      getFiles() { return all; }
      getMarkdownFiles() { return [note]; }
      async cachedRead(file) { return file.content; }
      async read(file) { return file.content; }
      async process(file, fn) {
        file.content = fn(file.content);
        log("note written; Obsidian will re-render the block");
        sim.changed();
        return file.content;
      }
    })();

    const app = {
      vault,
      metadataCache: { on() { return {}; }, offref() {}, getFileCache() { return null; } },
      workspace: { getActiveViewOfType() { return null; } }
    };

    const plugin = new JanusBundle.default(app, {});
    await plugin.onload();
    if (!window.__processor) throw new Error("Janus did not register its code block processor");

    function deepAll(selector, root = document) {
      const found = [...root.querySelectorAll(selector)];
      for (const element of root.querySelectorAll("*")) {
        if (element.shadowRoot) found.push(...deepAll(selector, element.shadowRoot));
      }
      return found;
    }

    const sim = window.sim = {
      current: null,
      gapOpen: false,
      resume: null,
      render(element) {
        const ctx = {
          sourcePath: "note.md",
          children: [],
          getSectionInfo: () => ({ lineStart: sim.line(), lineEnd: sim.line() + 5, text: note.content }),
          addChild(child) { this.children.push(child); }
        };
        element.__ctx = ctx;
        window.__processor(sim.inner(), element, ctx);
      },
      inner() {
        const match = note.content.match(/```janus\n([\s\S]*?)\n```/);
        return match ? match[1] : "";
      },
      line() {
        return note.content.slice(0, note.content.indexOf("```janus")).split("\n").length - 1;
      },
      newEl() {
        const element = document.createElement("div");
        element.className = "block-language-janus";
        return element;
      },
      unload(element) {
        if (element.__ctx) element.__ctx.children.forEach(child => child.unload());
      },
      mount() {
        const element = sim.newEl();
        slot.append(element);
        sim.current = element;
        sim.render(element);
      },
      changed() {
        const old = sim.current;
        if (!old) return;
        const next = sim.newEl();
        sim.current = next;
        const mode = order.value;
        log(`render order: ${mode}`);

        if (mode === "atomic") {
          setTimeout(() => {
            old.replaceWith(next);
            sim.render(next);
            sim.unload(old);
          }, 0);
        } else if (mode === "detached") {
          setTimeout(() => {
            sim.render(next);
            setTimeout(() => {
              old.replaceWith(next);
              sim.unload(old);
            }, 30);
          }, 0);
        } else if (mode === "old-first" || mode === "old-first-slow") {
          const gap = mode === "old-first-slow" ? 1000 : 60;
          setTimeout(() => {
            log("old block unloaded");
            sim.unload(old);
            old.remove();
            log(`old block removed; holding the gap for ${gap} ms (production old-first is ~60 ms)`);
            setTimeout(() => {
              slot.append(next);
              log("new block connected; rendering");
              sim.render(next);
            }, gap);
          }, 0);
        } else if (mode === "unload-first") {
          setTimeout(() => {
            sim.unload(old);
            old.replaceWith(next);
            setTimeout(() => sim.render(next), 20);
          }, 0);
        }
      }
    };

    let hostRef = null;
    let actionHost = null;
    let actionLock = 0;
    let runsBase = 0;
    let belowBase = 0;
    let emptyFrames = 0;
    let gapActive = false;
    let actionTimer = null;

    function findHost() { return slot.querySelector(".janus-widget"); }

    function deepActive() {
      let active = document.activeElement;
      while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
      return active;
    }

    function probeInput() {
      const host = findHost();
      return host?.shadowRoot?.getElementById("demo-probe-input") ?? null;
    }

    function probeScroll() {
      const host = findHost();
      return host?.shadowRoot?.getElementById("demo-probe-scroll") ?? null;
    }

    function installProbe(host) {
      const root = host.shadowRoot;
      const body = root?.querySelector("body");
      if (!body || root.getElementById("demo-probe")) return false;

      const style = document.createElement("style");
      style.textContent = `
        #demo-probe { margin: 16px 0 4px; padding: 12px; border: 2px dashed #d946ef; border-radius: 8px; background: #1b1020; color: #f5d0fe; font: 12px/1.4 ui-monospace, SFMono-Regular, Consolas, monospace; }
        #demo-probe .demo-probe-title { font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #f0abfc; margin-bottom: 8px; }
        #demo-probe label { display: flex; gap: 8px; align-items: center; }
        #demo-probe .demo-probe-hint { margin-top: 4px; color: #d8b4fe; }
        #demo-probe input { flex: 1; min-width: 0; padding: 6px 8px; border: 1px solid #a21caf; border-radius: 4px; background: #2a1230; color: #fdf4ff; font: inherit; }
        #demo-probe input:focus { outline: 3px solid #22c55e; outline-offset: 1px; }
        #demo-probe input:not(:focus) { outline: 3px solid #ef4444; outline-offset: 1px; }
        #demo-probe-scroll { height: 96px; overflow: auto; margin-top: 8px; border: 1px solid #a21caf; border-radius: 4px; background: #120814; }
        #demo-probe-scroll div { padding: 2px 6px; }
        #demo-probe-scroll .demo-probe-top, #demo-probe-scroll .demo-probe-bottom { color: #f0abfc; font-weight: 700; background: #2a1230; }
      `;
      root.append(style);

      const panel = document.createElement("div");
      panel.id = "demo-probe";
      panel.innerHTML = `
        <div class="demo-probe-title">Test probe — injected by the demo</div>
        <label>Focus + caret <input id="demo-probe-input" value="hello world"></label>
        <div class="demo-probe-hint">Green ring = focused, red ring = not focused. Ctrl+Enter here saves without moving focus.</div>
        <div id="demo-probe-scroll">
          <div class="demo-probe-top">TOP</div>
          ${Array.from({ length: 20 }, (_, index) => `<div>Row ${String(index + 1).padStart(2, "0")}</div>`).join("")}
          <div class="demo-probe-bottom">BOTTOM</div>
        </div>
      `;
      body.append(panel);
      const input = panel.querySelector("input");
      input.addEventListener("keydown", event => {
        event.stopPropagation();
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          saveOwnConfig();
        }
      });
      hostRef = host;
      log("probe installed inside the widget's Shadow DOM");
      return true;
    }

    function installProbeIfNeeded() {
      const host = findHost();
      if (!host?.shadowRoot?.querySelector("body")) return;
      if (host.shadowRoot.getElementById("demo-probe")) return;
      installProbe(host);
    }

    function startAction(label) {
      if (Date.now() < actionLock) return false;
      actionLock = Date.now() + 3000;
      actionHost = findHost();
      runsBase = window.runs;
      belowBase = after.getBoundingClientRect().top;
      emptyFrames = 0;
      gapActive = false;
      warning.hidden = true;
      log(`— ${label} —`);
      clearTimeout(actionTimer);
      return true;
    }

    function summarize() {
      const host = findHost();
      const same = host === actionHost;
      const runs = window.runs - runsBase;
      const below = Math.round(after.getBoundingClientRect().top);
      const input = probeInput();
      const scroll = probeScroll();
      log(`result: host ${same ? "same" : host ? "replaced" : "missing"}, script runs +${runs}, empty frames ${emptyFrames}, focus ${deepActive() === input ? "kept" : "lost"}, scroll ${scroll ? Math.round(scroll.scrollTop) : "?"}px, below ${below}px (start ${Math.round(belowBase)}px)`);
      installProbeIfNeeded();
    }

    function update() {
      const host = findHost();
      const input = probeInput();
      const scroll = probeScroll();
      const active = deepActive();
      const focused = active === input;
      const focusName = focused ? "probe input" : active === document.body ? "body" : (active?.tagName?.toLowerCase() ?? "none");
      status.focus.textContent = focusName;
      status.focus.className = focused ? "good" : "bad";
      status.selection.textContent = focused
        ? input.selectionStart === input.selectionEnd
          ? `caret ${input.selectionStart}`
          : `${input.selectionStart}–${input.selectionEnd}`
        : "none";
      status.selection.className = focused ? "good" : "bad";
      status.scroll.textContent = scroll ? `${Math.round(scroll.scrollTop)}px` : "–";
      status.scroll.className = scroll && scroll.scrollTop > 0 ? "good" : "bad";
      status.host.textContent = host ? (host === hostRef ? "same host" : "replaced") : "detached";
      status.host.className = host && host === hostRef ? "good" : "bad";
      status.runs.textContent = String(window.runs - runsBase);
      status.empty.textContent = String(emptyFrames);
      status.empty.className = emptyFrames ? "bad" : "good";
      status.below.textContent = `${Math.round(after.getBoundingClientRect().top)}px`;
      status.below.className = Math.round(after.getBoundingClientRect().top) === Math.round(belowBase) ? "good" : "bad";
    }

    function tick() {
      const host = findHost();
      const visible = !!host && host.offsetHeight > 20;
      const loading = !!document.querySelector(".janus-widget.janus-loading");
      if (!visible && !loading) {
        emptyFrames++;
        warning.hidden = false;
        if (!gapActive) {
          gapActive = true;
          log(`empty frame: no widget and no loading shell (below ${Math.round(after.getBoundingClientRect().top)}px)`);
        }
      } else {
        warning.hidden = true;
        gapActive = false;
      }
      requestAnimationFrame(tick);
    }

    function saveOwnConfig() {
      if (!startAction("widget writes its own config")) return;
      const handle = deepAll(".cr-handle")[0];
      if (!handle) {
        log("no resize handle found; wait for the widget to mount");
        return;
      }
      log("sending ArrowRight to the resize handle (the widget saves after 600 ms)");
      handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      // A button click moves focus; put it back so the save itself is what loses it.
      probeInput()?.focus();
      setTimeout(summarize, 2600);
    }

    document.getElementById("save").addEventListener("click", saveOwnConfig);

    let external = 0;
    document.getElementById("external").addEventListener("click", () => {
      if (!startAction("external edit (not the widget's own write)")) return;
      const previous = note.content;
      note.content = note.content.replace(/"width":\d+/, `"width":${40 + (external++ % 3) * 5}`);
      if (note.content === previous) note.content = previous.replace("card1:", "card1: ");
      log("note changed outside the widget; expect a remount");
      sim.changed();
      setTimeout(summarize, 1800);
    });

    document.getElementById("reset").addEventListener("click", () => location.reload());

    log("loading the renderer bundle");
    sim.mount();
    const host = await new Promise((resolve, reject) => {
      const started = Date.now();
      const poll = () => {
        const found = findHost();
        const ready = found?.shadowRoot?.querySelector("body") && found.shadowRoot.querySelector(".cr-card");
        if (ready) return resolve(found);
        if (Date.now() - started > 5000) return reject(new Error("the widget did not mount"));
        setTimeout(poll, 50);
      };
      poll();
    });
    installProbe(host);
    actionHost = host;
    belowBase = after.getBoundingClientRect().top;
    runsBase = window.runs;
    requestAnimationFrame(tick);
    setInterval(update, 100);
    setInterval(installProbeIfNeeded, 500);
    update();
    log("ready: focus the probe input, select text, scroll, then save");
  } catch (error) {
    log(`fatal: ${error.message}`);
    console.error(error);
  }
})();
