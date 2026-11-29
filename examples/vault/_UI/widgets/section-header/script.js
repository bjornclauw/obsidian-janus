(() => {
  const $ = id => document.getElementById(id);
  const config = ui.context.config || {};

  let values;
  let editing = false;

  function text(value, fallback = "") {
    if (value === undefined || value === null) return fallback;
    return String(value);
  }

  function formatNumber(value) {
    const textValue = String(value ?? "").trim();
    return /^\d+$/.test(textValue) ? textValue.padStart(2, "0") : textValue;
  }

  function load() {
    values = {
      number: text(config.number),
      title: text(config.title, "Section"),
      subtitle: text(config.subtitle)
    };
  }

  function paint() {
    $("sh-number").textContent = formatNumber(values.number);
    $("sh-number").hidden = !values.number.trim();
    $("sh-title").textContent = values.title.trim() || "Section";
    $("sh-sub").textContent = values.subtitle;
    $("sh-sub").hidden = !values.subtitle.trim();
  }

  function setStatus(message = "", error = false) {
    const node = $("sh-status");
    node.textContent = message;
    node.classList.toggle("is-error", error);
  }

  function showHead() {
    editing = false;
    $("sh-form").hidden = true;
    $("sh-head").hidden = false;
    $("sh-save").disabled = false;
    setStatus("");
    paint();
  }

  function render() {
    load();
    showHead();
  }

  function openEditor() {
    if (editing) return;
    editing = true;
    $("sh-in-number").value = formatNumber(values.number);
    $("sh-in-title").value = values.title;
    $("sh-in-sub").value = values.subtitle;
    $("sh-head").hidden = true;
    $("sh-form").hidden = false;
    setStatus("");
    $("sh-in-title").focus();
    $("sh-in-title").select();
  }

  function closeEditor() {
    showHead();
    $("sh-edit").focus();
  }

  async function save() {
    const number = formatNumber($("sh-in-number").value);
    const title = $("sh-in-title").value.trim() || "Section";
    const subtitle = $("sh-in-sub").value.trim();
    const button = $("sh-save");

    button.disabled = true;
    setStatus("Saving…");
    try {
      await ui.block.setConfig({ number, title, subtitle });
      values = { number, title, subtitle };
      showHead();
    } catch (error) {
      setStatus(error.message, true);
      button.disabled = false;
    }
  }

  $("sh-edit").addEventListener("click", openEditor);
  $("sh-cancel").addEventListener("click", closeEditor);
  $("sh-form").addEventListener("submit", event => {
    event.preventDefault();
    void save();
  });
  $("sh-form").addEventListener("keydown", event => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeEditor();
    }
  });

  render();
})();
