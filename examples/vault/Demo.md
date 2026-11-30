# Demo UI

## New note

```ui
new-note
```

## Weather

```ui
weather
latitude: 51.05
longitude: 3.72
city: Gent
min-height: 38rem
```

## Inline block

```ui
@inline
<div id="inline-demo">Loading…</div>
<style>
#inline-demo {
  padding: 12px;
  border: 1px solid var(--background-modifier-border);
  border-radius: 8px;
}
</style>
<script>
document.getElementById("inline-demo").textContent = `Today: ${ui.dates.today()}`;
</script>
```

## Local assets

```ui
@inline
<div class="local-demo" id="local-demo">
  <strong>Local assets</strong>
  <span id="local-demo-message">Waiting for the local script…</span>
</div>
<link rel="stylesheet" href="_UI/lib/demo.css">
<script src="_UI/lib/demo.js"></script>
<script>
document.getElementById("local-demo-message").textContent = window.demoMessage;
</script>
```
