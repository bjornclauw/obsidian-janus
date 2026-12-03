(() => {
  const LAYOUT = "vertical"; // "horizontal" or "vertical"
  const HORIZONTAL = LAYOUT === "horizontal";
  const MIN = 8; // smallest card width, in percent of the row
  const SNAPS = [20, 25, 33.33, 40, 50, 60, 66.67, 75, 80];
  const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;

  const $ = id => root.querySelector("#" + id);
  const box = $("cr"), row = $("cr-row"), editor = $("cr-editor"), menu = $("cr-menu");
  const config = janus.context.config || {};

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const round = n => Math.round(n * 100) / 100;
  const sum = list => list.reduce((total, c) => total + c.width, 0);
  const isObject = v => !!v && typeof v === "object" && !Array.isArray(v);

  /* ------------------------------------------------------------ data */

  const SETTINGS = ["gap", "radius", "image-height", "image-fit", "image-position", "image-radius", "image-size"];
  const settings = {};
  SETTINGS.forEach(key => { if (config[key] !== undefined && config[key] !== "") settings[key] = config[key]; });

  let storedKeys = Object.keys(config).filter(key => /^card\d+$/.test(key))
    .sort((a, b) => Number(a.slice(4)) - Number(b.slice(4)));

  // A line that cannot be parsed is kept as it is, so saving never destroys it.
  function parseCard(value) {
    try {
      const data = JSON.parse(String(value));
      if (isObject(data)) return { data, width: Number(data.width) || 0 };
    } catch (error) { /* handled below */ }
    return { broken: String(value), data: {}, width: 0 };
  }

  let cards = storedKeys.map(key => parseCard(config[key]));
  if (!cards.length) cards = [newCard()];
  fillWidths();

  function newCard() {
    return { data: { title: "Title", text: "Right-click to edit this card." }, width: 0 };
  }

  function fillWidths() {
    const missing = cards.filter(c => !(c.width > 0));
    if (missing.length) {
      const free = 100 - sum(cards.filter(c => c.width > 0));
      const share = free >= MIN * missing.length ? free / missing.length : 100 / cards.length;
      missing.forEach(c => { c.width = round(share); });
    }
    fit();
  }

  // A row never adds up to more than 100 percent.
  function fit() {
    const total = sum(cards);
    if (total > 100.05) cards.forEach(c => { c.width = round(c.width * 100 / total); });
  }

  function serialize(card) {
    if (card.broken !== undefined) return card.broken;
    const out = {};
    for (const [key, value] of Object.entries(card.data)) {
      if (value !== undefined && value !== "") out[key] = value;
    }
    out.width = card.width;
    return JSON.stringify(out);
  }

  let queue = Promise.resolve();
  function save() {
    const patch = {};
    const keys = cards.map((card, i) => "card" + (i + 1));
    cards.forEach((card, i) => { patch[keys[i]] = serialize(card); });
    storedKeys.filter(key => !keys.includes(key)).forEach(key => { patch[key] = null; });
    SETTINGS.forEach(key => {
      if (settings[key] !== undefined) patch[key] = settings[key];
      else if (config[key] !== undefined) patch[key] = null;
    });
    queue = queue.then(async () => {
      try {
        await janus.block.setConfig(patch);
        storedKeys = keys;
        status("");
      } catch (error) {
        status("Not saved: " + error.message);
      }
    });
    return queue;
  }

  function status(message) {
    $("cr-status").textContent = message;
    $("cr-status").hidden = !message;
  }

  function commit() { render(); return save(); }

  /* ------------------------------------------------------------ files */

  let fileCache;
  function files() {
    if (!fileCache) {
      try { fileCache = janus.vault.listFiles("").map(f => f.path); }
      catch (error) { fileCache = []; }
    }
    return fileCache;
  }

  // Accepts a full path, a file name, or a [[wiki link]].
  function findFile(link) {
    const clean = String(link).trim().replace(/^!?\[\[/, "").replace(/\]\]$/, "").split("|")[0].split("#")[0].trim();
    if (!clean) return null;
    const wanted = [clean.toLowerCase(), clean.toLowerCase() + ".md"];
    const all = files();
    return all.find(p => wanted.includes(p.toLowerCase()))
      || all.find(p => wanted.some(w => p.toLowerCase().endsWith("/" + w)))
      || null;
  }

  function imageUrl(value) {
    if (/^https?:\/\//i.test(value)) return value;
    const path = findFile(value) || String(value).trim();
    try { return janus.vault.getResourcePath(path); }
    catch (error) { return ""; }
  }

  /* ------------------------------------------------------------ markdown */

  const INLINE = /(`[^`]+`)|(!?\[\[[^\]]+\]\])|(\[[^\]]+\]\([^)\s]+\))|(\*\*[\s\S]+?\*\*)|(==[\s\S]+?==)|(~~[\s\S]+?~~)|(\*[^*\s][^*]*?\*|\b_[^_]+_\b)|(https?:\/\/[^\s<)]+)/;

  function link(label, target) {
    const a = el("a", "", label);
    a.href = "#";
    a.addEventListener("click", async event => {
      event.preventDefault();
      event.stopPropagation();
      if (/^(https?|mailto|obsidian):/i.test(target)) { window.open(target); return; }
      let name = target;
      try { name = decodeURIComponent(target); } catch (error) { /* keep as typed */ }
      const path = findFile(name);
      if (!path) { janus.notify("Note not found: " + name); return; }
      try { await janus.navigation.open(path, { newPane: event.ctrlKey || event.metaKey }); }
      catch (error) { janus.notify(error.message); }
    });
    return a;
  }

  function inline(parent, text) {
    let rest = text;
    while (rest) {
      const m = INLINE.exec(rest);
      if (!m) break;
      parent.append(rest.slice(0, m.index));
      const token = m[0];
      const wrap = (tag, cut) => { const n = el(tag); inline(n, token.slice(cut, -cut)); parent.append(n); };
      if (m[1]) parent.append(el("code", "", token.slice(1, -1)));
      else if (m[2]) {
        const [target, alias] = token.replace(/^!?\[\[/, "").slice(0, -2).split("|");
        if (token.startsWith("!") && IMAGE_EXT.test(target)) {
          const img = el("img", "cr-embed");
          img.src = imageUrl(target);
          img.alt = target;
          if (/^\d+$/.test(alias || "")) img.style.width = alias + "px";
          parent.append(img);
        } else parent.append(link(alias || target, target));
      } else if (m[3]) {
        const parts = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
        parent.append(link(parts[1], parts[2]));
      } else if (m[4]) wrap("strong", 2);
      else if (m[5]) wrap("mark", 2);
      else if (m[6]) wrap("del", 2);
      else if (m[7]) wrap("em", 1);
      else parent.append(link(token, token));
      rest = rest.slice(m.index + token.length);
    }
    parent.append(rest);
  }

  function markdown(target, source) {
    let list = null, paragraph = null;
    for (const line of String(source).split("\n")) {
      const item = line.match(/^(\s*)([-*+]|\d+[.)])\s+(?:\[( |x|X)\]\s+)?(.*)$/);
      const heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (item) {
        paragraph = null;
        const tag = /\d/.test(item[2]) ? "ol" : "ul";
        if (!list || list.tagName.toLowerCase() !== tag) {
          list = el(tag);
          if (tag === "ol") list.start = parseInt(item[2], 10);
          target.append(list);
        }
        const li = el("li");
        li.style.marginLeft = Math.floor(item[1].replace(/\t/g, "  ").length / 2) + "em";
        if (item[3] !== undefined) li.append(item[3] === " " ? "\u2610 " : "\u2611 ");
        inline(li, item[4]);
        list.append(li);
      } else if (heading) {
        list = paragraph = null;
        const h = el("div", "cr-heading");
        inline(h, heading[2]);
        target.append(h);
      } else if (!line.trim()) {
        list = paragraph = null;
      } else {
        list = null;
        if (!paragraph) { paragraph = el("p"); target.append(paragraph); }
        else paragraph.append(el("br"));
        inline(paragraph, line);
      }
    }
  }

  /* ------------------------------------------------------------ cards */

  const pick = (data, key, settingKey, fallback) => data[key] ?? settings[settingKey] ?? fallback;
  const px = (value, fallback) => (Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : fallback) + "px";

  function buildCard(card, index) {
    const data = card.data;
    const node = el("article", "cr-card cr-" + LAYOUT);
    node.tabIndex = 0;
    node.style.setProperty("--w", card.width);
    if (card.broken !== undefined) {
      node.classList.add("is-broken");
      node.append(el("div", "cr-error", `card${index + 1} is not valid JSON. Fix it in the block source.`));
    } else {
      if (data.borderColor) node.style.setProperty("--cr-border", data.borderColor);
      if (data.titleColor) node.style.setProperty("--cr-title", data.titleColor);

      if (data.imageEnabled !== false && data.image) {
        const frame = el("div", "cr-image");
        const img = el("img");
        img.src = imageUrl(data.image);
        img.alt = data.title || "";
        img.draggable = false;
        img.style.objectFit = pick(data, "imageFit", "image-fit", "cover");
        img.style.objectPosition = pick(data, "imagePosition", "image-position", "center");
        img.style.borderRadius = px(pick(data, "imageRadius", "image-radius", 0), 0);
        const height = px(pick(data, "imageHeight", "image-height", 180), 180);
        if (HORIZONTAL) {
          frame.style.minHeight = height;
          frame.style.flexBasis = Math.min(80, Math.max(10, Number(pick(data, "imageSize", "image-size", 40)) || 40)) + "%";
          if (data.imageSide === "right") node.classList.add("image-right");
        } else frame.style.height = height;
        frame.append(img);
        node.append(frame);
      }

      const body = el("div", "cr-body");
      body.style.textAlign = data.alignment || "center";
      body.style.justifyContent = { top: "flex-start", bottom: "flex-end" }[data.verticalAlignment]
        || (HORIZONTAL ? "center" : "flex-start");
      if (data.titleEnabled !== false && data.title) {
        const title = el("div", "cr-title");
        title.setAttribute("role", "heading");
        title.setAttribute("aria-level", "4");
        inline(title, data.title);
        body.append(title);
      }
      if (data.text) {
        const text = el("div", "cr-text");
        markdown(text, data.text);
        body.append(text);
      }
      node.append(body);

      const tools = el("div", "cr-tools janus-no-print");
      const add = el("button", "", "+ Card");
      add.type = "button";
      add.addEventListener("click", event => {
        event.stopPropagation();
        insert(index + 1, newCard());
      });
      tools.append(add);
      node.append(tools);
    }

    const more = el("button", "cr-more janus-no-print", "\u22EF");
    more.type = "button";
    more.setAttribute("aria-label", "Card menu");
    more.addEventListener("click", event => {
      event.stopPropagation();
      const r = more.getBoundingClientRect();
      openMenu(index, r.left, r.bottom);
    });
    node.append(more);

    node.addEventListener("contextmenu", event => {
      event.preventDefault();
      event.stopPropagation();
      let { clientX: x, clientY: y } = event;
      if (!x && !y) { const r = node.getBoundingClientRect(); x = r.left + 10; y = r.top + 10; }
      openMenu(index, x, y);
    });
    node.addEventListener("dblclick", event => {
      if (!event.target.closest("a, button, .cr-handle")) openEditor(index);
    });
    node.append(buildHandle(index));
    return node;
  }

  function render() {
    row.style.setProperty("--gap", px(settings.gap ?? 10, 10));
    row.style.setProperty("--radius", px(settings.radius ?? 8, 8));
    row.replaceChildren(...cards.map(buildCard));
  }

  /* ------------------------------------------------------------ resizing */

  function buildHandle(index) {
    const handle = el("div", "cr-handle janus-no-print");
    handle.tabIndex = 0;
    handle.setAttribute("role", "separator");
    handle.setAttribute("aria-orientation", "vertical");
    handle.setAttribute("aria-label", "Resize card " + (index + 1));
    handle.title = "Drag to resize. Shift: no snapping. Double-click: equal widths.";
    const badge = el("span", "cr-badge");
    handle.append(badge);

    const label = () => {
      const next = cards[index + 1];
      badge.textContent = Math.round(cards[index].width) + "%" + (next ? " | " + Math.round(next.width) + "%" : "");
    };

    // Between two cards the pair keeps its total. The last card uses the free space.
    function apply(start, startNext, width, snap) {
      const card = cards[index], next = cards[index + 1];
      const total = next ? start + startNext : 100 - (sum(cards) - card.width);
      if (snap) {
        const points = next ? [...SNAPS, total / 2] : [...SNAPS, total];
        const hit = points.find(p => Math.abs(p - width) < 1.2);
        width = hit === undefined ? Math.round(width) : hit;
      }
      const max = next ? total - MIN : total;
      width = round(Math.min(Math.max(width, MIN), Math.max(MIN, max)));
      card.width = width;
      if (next) next.width = round(total - width);
      const nodes = row.children;
      nodes[index].style.setProperty("--w", card.width);
      if (next) nodes[index + 1].style.setProperty("--w", next.width);
      label();
    }

    let drag = null;
    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      drag = { x: event.clientX, a: cards[index].width, b: cards[index + 1]?.width, moved: false };
      handle.setPointerCapture(event.pointerId);
      handle.classList.add("is-active");
      label();
    });
    handle.addEventListener("pointermove", event => {
      if (!drag) return;
      const delta = (event.clientX - drag.x) / (row.getBoundingClientRect().width || 1) * 100;
      if (Math.abs(event.clientX - drag.x) < 2 && !drag.moved) return;
      drag.moved = true;
      apply(drag.a, drag.b, drag.a + delta, !event.shiftKey);
    });
    const end = () => {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      handle.classList.remove("is-active");
      if (moved) save();
    };
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
    handle.addEventListener("dblclick", event => {
      event.stopPropagation();
      const card = cards[index], next = cards[index + 1];
      if (next) card.width = next.width = round((card.width + next.width) / 2);
      else card.width = round(100 - (sum(cards) - card.width));
      commit();
    });

    let timer;
    handle.addEventListener("keydown", event => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (!step) return;
      event.preventDefault();
      event.stopPropagation();
      const a = cards[index].width;
      apply(a, cards[index + 1]?.width, a + step * (event.shiftKey ? 5 : 1), false);
      clearTimeout(timer);
      timer = setTimeout(save, 600);
    });
    return handle;
  }

  function setWidth(index, percent) {
    const others = cards.filter((c, i) => i !== index);
    percent = Math.min(percent, 100 - MIN * others.length);
    const rest = sum(others);
    cards[index].width = round(percent);
    others.forEach(c => { c.width = round(c.width * (100 - percent) / rest); });
    commit();
  }

  function equalWidths() {
    cards.forEach(c => { c.width = round(Math.floor(10000 / cards.length) / 100); });
    commit();
  }

  /* ------------------------------------------------------------ actions */

  function insert(at, card) {
    const share = 100 / (cards.length + 1);
    const free = 100 - sum(cards);
    if (free >= share - 0.1) card.width = round(share);
    else {
      const total = sum(cards);
      cards.forEach(c => { c.width = round(c.width * (100 - share) / total); });
      card.width = round(share);
    }
    cards.splice(at, 0, card);
    fit();
    return commit();
  }

  async function remove(index) {
    if (!(await janus.confirm("Delete this card?"))) return;
    const before = sum(cards);
    cards.splice(index, 1);
    if (!cards.length) cards = [newCard()];
    const after = sum(cards);
    if (after > 0) cards.forEach(c => { c.width = round(c.width * before / after); });
    fillWidths();
    commit();
  }

  function move(index, step) {
    const [card] = cards.splice(index, 1);
    cards.splice(index + step, 0, card);
    commit();
  }

  const clone = card => JSON.parse(JSON.stringify(card));

  async function copy(index) {
    try {
      await navigator.clipboard.writeText(serialize(cards[index]));
      janus.notify("Card copied");
    } catch (error) { janus.notify("Could not copy: " + error.message); }
  }

  async function paste(at) {
    try {
      const card = parseCard(await navigator.clipboard.readText());
      if (card.broken !== undefined) { janus.notify("The clipboard does not hold a card."); return; }
      insert(at, card);
    } catch (error) { janus.notify("Could not paste: " + error.message); }
  }

  /* ------------------------------------------------------------ menu */

  function closeMenu() {
    menu.hidden = true;
  }

  function openMenu(index, clientX, clientY) {
    const card = cards[index];
    const broken = card.broken !== undefined;
    menu.replaceChildren();
    const item = (label, action, off, cls) => {
      const b = el("button", "cr-item" + (cls ? " " + cls : ""), label);
      b.type = "button";
      b.setAttribute("role", "menuitem");
      b.disabled = !!off;
      b.addEventListener("click", () => { closeMenu(); action(); });
      menu.append(b);
    };
    const line = () => menu.append(el("hr"));

    item("Edit card", () => openEditor(index), broken);
    line();
    item("Add card left", () => insert(index, newCard()));
    item("Add card right", () => insert(index + 1, newCard()));
    item("Duplicate", () => insert(index + 1, clone(card)));
    item("Copy card", () => copy(index));
    item("Paste card right", () => paste(index + 1));
    line();
    item("Move left", () => move(index, -1), index === 0);
    item("Move right", () => move(index, 1), index === cards.length - 1);
    if (HORIZONTAL) item("Swap image side", () => {
      card.data.imageSide = card.data.imageSide === "right" ? "left" : "right";
      commit();
    }, broken);
    line();
    menu.append(el("div", "cr-label", "Width"));
    const widths = el("div", "cr-widths");
    [25, 33.33, 50, 66.67, 75, 100].forEach(p => {
      const b = el("button", "", Math.round(p) + "%");
      b.type = "button";
      b.disabled = p > 100 - MIN * (cards.length - 1) + 0.01;
      if (Math.abs(card.width - p) < 0.5) b.classList.add("is-current");
      b.addEventListener("click", () => { closeMenu(); setWidth(index, p); });
      widths.append(b);
    });
    menu.append(widths);
    item("Equal widths", equalWidths);
    item("Row settings", openSettings);
    line();
    item("Delete card", () => remove(index), false, "is-danger");

    // Positioned in the widget; Janus moves it to the portal layer while open.
    menu.hidden = false;
    const frame = box.getBoundingClientRect();
    const left = Math.max(0, Math.min(clientX - frame.left, frame.width - menu.offsetWidth));
    const top = Math.max(0, clientY - frame.top);
    menu.style.left = left + "px";
    menu.style.top = top + "px";
    menu.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
  }

  menu.addEventListener("keydown", event => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (event.key === "Escape") closeMenu();
    else if (step) {
      const items = [...menu.querySelectorAll("button:not(:disabled)")];
      const at = items.indexOf(root.activeElement);
      items[(at + step + items.length) % items.length].focus();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  });
  menu.addEventListener("contextmenu", event => event.preventDefault());
  window.addEventListener("pointerdown", event => {
    if (!menu.hidden && !event.composedPath().includes(menu)) closeMenu();
  }, true);

  /* ------------------------------------------------------------ forms */

  const opts = (...list) => list.map(([value, label]) => ({ value, label }));
  const FIT = opts(["", "Default"], ["cover", "Cover"], ["contain", "Contain"], ["fill", "Stretch"], ["none", "None"]);
  const POSITION = opts(["", "Default"], ["center", "Center"], ["top", "Top"], ["bottom", "Bottom"], ["left", "Left"], ["right", "Right"]);

  function openForm(heading, fields, values, onSave) {
    closeMenu();
    const form = el("form", "cr-form");
    form.append(el("div", "cr-form-title", heading));
    const inputs = [];
    for (const field of fields) {
      const wrap = el("label", "cr-field" + (field.wide ? " is-wide" : ""));
      wrap.append(el("span", "", field.label));
      let input;
      if (field.type === "select") {
        input = el("select");
        for (const o of field.options) { const n = el("option", "", o.label); n.value = o.value; input.append(n); }
      } else if (field.type === "textarea") {
        input = el("textarea");
        input.rows = 6;
      } else {
        input = el("input");
        input.type = field.type;
        if (field.type === "number") { input.min = field.min ?? 0; input.step = "any"; }
      }
      const value = values[field.key];
      if (field.type === "checkbox") input.checked = value !== false;
      else input.value = value ?? field.fallback ?? "";
      if (field.placeholder) input.placeholder = field.placeholder;
      inputs.push({ field, input, initial: input.value });
      if (field.color) {
        const group = el("span", "cr-color");
        const picker = el("input");
        picker.type = "color";
        picker.setAttribute("aria-label", field.label + " picker");
        if (/^#[0-9a-f]{6}$/i.test(input.value)) picker.value = input.value;
        picker.addEventListener("input", () => { input.value = picker.value; });
        group.append(input, picker);
        wrap.append(group);
      } else wrap.append(input);
      if (field.images) {
        const data = el("datalist");
        data.id = "cr-images";
        files().filter(p => IMAGE_EXT.test(p)).forEach(p => { const o = el("option"); o.value = p; data.append(o); });
        input.setAttribute("list", data.id);
        wrap.append(data);
      }
      form.append(wrap);
    }
    const actions = el("div", "cr-actions");
    const ok = el("button", "cr-save", "Save");
    ok.type = "submit";
    const cancel = el("button", "", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", closeForm);
    actions.append(ok, cancel);
    form.append(actions);

    form.addEventListener("submit", event => {
      event.preventDefault();
      const result = {};
      for (const { field, input, initial } of inputs) {
        if (field.type === "checkbox") result[field.key] = input.checked ? undefined : false;
        else if (input.value === initial) result[field.key] = values[field.key];
        else if (input.value.trim() === "") result[field.key] = undefined;
        else if (field.type === "number") result[field.key] = Number(input.value);
        else result[field.key] = field.type === "textarea" ? input.value : input.value.trim();
      }
      closeForm();
      onSave(result);
    });
    form.addEventListener("keydown", event => {
      if (event.key === "Escape") { event.preventDefault(); closeForm(); }
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); form.requestSubmit(); }
    });
    editor.replaceChildren(form);
    editor.hidden = false;
    form.querySelector("input, textarea, select").focus();
  }

  function closeForm() {
    editor.hidden = true;
    editor.replaceChildren();
  }

  // Typing in a field must not reach the note editor behind the widget.
  for (const type of ["keydown", "keyup", "keypress", "input", "beforeinput", "paste", "copy", "cut", "mousedown", "click", "contextmenu"]) {
    editor.addEventListener(type, event => event.stopPropagation());
  }

  function openEditor(index) {
    const card = cards[index];
    if (card.broken !== undefined) return;
    const fields = [
      { key: "title", label: "Title", type: "text", wide: true },
      { key: "titleEnabled", label: "Show title", type: "checkbox" },
      { key: "imageEnabled", label: "Show image", type: "checkbox" },
      { key: "text", label: "Text (Markdown)", type: "textarea", wide: true },
      { key: "image", label: "Image (vault file or URL)", type: "text", wide: true, images: true },
      ...(HORIZONTAL ? [
        { key: "imageSide", label: "Image side", type: "select", options: opts(["left", "Left"], ["right", "Right"]), fallback: "left" },
        { key: "imageSize", label: "Image width (%)", type: "number", min: 10, placeholder: "40" }
      ] : []),
      { key: "imageHeight", label: HORIZONTAL ? "Minimum height (px)" : "Image height (px)", type: "number", placeholder: "180" },
      { key: "imageFit", label: "Image fit", type: "select", options: FIT },
      { key: "imagePosition", label: "Image position", type: "select", options: POSITION },
      { key: "imageRadius", label: "Image radius (px)", type: "number", placeholder: "0" },
      { key: "alignment", label: "Text alignment", type: "select", options: opts(["left", "Left"], ["center", "Center"], ["right", "Right"]), fallback: "center" },
      { key: "verticalAlignment", label: "Vertical alignment", type: "select", options: opts(["top", "Top"], ["center", "Center"], ["bottom", "Bottom"]), fallback: HORIZONTAL ? "center" : "top" },
      { key: "borderColor", label: "Border and title bar color", type: "text", color: true, placeholder: "theme default" },
      { key: "titleColor", label: "Title text color", type: "text", color: true, placeholder: "theme default" },
      { key: "width", label: "Card width (% of row)", type: "number", min: MIN }
    ];
    openForm("Edit card " + (index + 1), fields, { ...card.data, width: card.width }, result => {
      const { width, ...rest } = result;
      card.data = { ...card.data, ...rest };
      if (width && width !== card.width) setWidth(index, Math.min(100, Math.max(MIN, width)));
      else commit();
    });
  }

  function openSettings() {
    const fields = [
      { key: "gap", label: "Space between cards (px)", type: "number", placeholder: "10" },
      { key: "radius", label: "Card corner radius (px)", type: "number", placeholder: "8" },
      { key: "image-height", label: HORIZONTAL ? "Minimum height (px)" : "Image height (px)", type: "number", placeholder: "180" },
      ...(HORIZONTAL ? [{ key: "image-size", label: "Image width (%)", type: "number", min: 10, placeholder: "40" }] : []),
      { key: "image-fit", label: "Image fit", type: "select", options: FIT },
      { key: "image-position", label: "Image position", type: "select", options: POSITION },
      { key: "image-radius", label: "Image radius (px)", type: "number", placeholder: "0" }
    ];
    openForm("Row settings", fields, settings, result => {
      for (const [key, value] of Object.entries(result)) {
        if (value === undefined) delete settings[key];
        else settings[key] = value;
      }
      commit();
    });
  }

  render();
})();
