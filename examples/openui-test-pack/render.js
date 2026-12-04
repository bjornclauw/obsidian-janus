janus.openui.register("Stack", (props, ctx) => {
  const direction = props.direction || "column";
  const gap = props.gap || "m";
  const align = props.align || "stretch";
  const justify = props.justify || "start";
  const wrap = props.wrap === true ? "wrap" : "nowrap";
  return `<div class="janus-pack-test-stack" data-direction="${ctx.escape(direction)}" data-gap="${ctx.escape(gap)}" data-align="${ctx.escape(align)}" data-justify="${ctx.escape(justify)}" data-wrap="${wrap}">${ctx.renderChildren(props.children)}</div>`;
});

janus.openui.register("Card", (props, ctx) => {
  const variant = props.variant || "card";
  return `<section class="janus-pack-test-card" data-variant="${ctx.escape(variant)}">${ctx.renderChildren(props.children)}</section>`;
});

janus.openui.register("CardHeader", (props, ctx) => {
  const title = props.title ? `<h3>${ctx.escape(props.title)}</h3>` : "";
  const subtitle = props.subtitle ? `<p>${ctx.escape(props.subtitle)}</p>` : "";
  return title || subtitle ? `<header class="janus-pack-test-card-header">${title}${subtitle}</header>` : "";
});

janus.openui.register("TextContent", (props, ctx) => {
  const size = props.size || "default";
  return `<p class="janus-pack-test-text" data-size="${ctx.escape(size)}">${ctx.escape(props.text)}</p>`;
});

janus.openui.register("MetricIndicatorInline", (props, ctx) => {
  const trend = props.trend && typeof props.trend === "object"
    ? `<span class="janus-pack-test-trend" data-direction="${ctx.escape(props.trend.direction)}">${ctx.escape(props.trend.direction)} ${ctx.escape(ctx.formatNumber(props.trend.value))}%</span>`
    : "";
  const subtext = props.subtext ? `<span class="janus-pack-test-subtext">${ctx.escape(props.subtext)}</span>` : "";
  return `<div class="janus-pack-test-metric"><strong>${ctx.escape(props.value)}</strong>${subtext}${trend}</div>`;
});

janus.openui.register("Button", {
  render(props, ctx) {
    const variant = props.variant || "secondary";
    const tone = props.type || "normal";
    const size = props.size || "medium";
    return `<button type="button" class="janus-pack-test-button" data-variant="${ctx.escape(variant)}" data-tone="${ctx.escape(tone)}" data-size="${ctx.escape(size)}">${ctx.escape(props.label)}</button>`;
  },
  mount(container, props) {
    const button = container.querySelector("button");
    if (!button) return;
    const label = String(props.label ?? "");
    let count = 0;
    const onClick = () => {
      count += 1;
      button.dataset.clicked = "true";
      button.textContent = `${label} (${count})`;
    };
    button.addEventListener("click", onClick);
    return () => button.removeEventListener("click", onClick);
  }
});
