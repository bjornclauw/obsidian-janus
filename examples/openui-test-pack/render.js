function strings(value) {
  return Array.isArray(value) ? value.map(item => String(item ?? "")) : [];
}

function numbers(value) {
  return Array.isArray(value)
    ? value.map(item => typeof item === "number" && Number.isFinite(item) ? item : null)
    : [];
}

function records(value) {
  return Array.isArray(value)
    ? value.map(item => item && typeof item === "object" && item.props ? item.props : item)
      .filter(item => item && typeof item === "object")
    : [];
}

function shortLabel(value, max = 10) {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function legend(items, ctx) {
  if (!items.length) return "";
  return `<div class="janus-pack-test-legend">${items.map((item, index) =>
    `<span class="janus-pack-test-legend-item janus-series-${index % 4}"><i class="janus-pack-test-swatch"></i>${ctx.escape(item)}</span>`
  ).join("")}</div>`;
}

function polar(cx, cy, radius, angle) {
  return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
}

function arcPath(cx, cy, radius, inner, start, end) {
  const full = end - start >= Math.PI * 2 - 0.0001;
  if (full) {
    const outer = `M${cx - radius} ${cy} A${radius} ${radius} 0 1 1 ${cx + radius} ${cy} A${radius} ${radius} 0 1 1 ${cx - radius} ${cy} Z`;
    if (!inner) return outer;
    return `${outer} M${cx - inner} ${cy} A${inner} ${inner} 0 1 0 ${cx + inner} ${cy} A${inner} ${inner} 0 1 0 ${cx - inner} ${cy} Z`;
  }
  const [x1, y1] = polar(cx, cy, radius, start);
  const [x2, y2] = polar(cx, cy, radius, end);
  const large = end - start > Math.PI ? 1 : 0;
  if (!inner) return `M${cx} ${cy} L${x1} ${y1} A${radius} ${radius} 0 ${large} 1 ${x2} ${y2} Z`;
  const [ix2, iy2] = polar(cx, cy, inner, end);
  const [ix1, iy1] = polar(cx, cy, inner, start);
  return `M${x1} ${y1} A${radius} ${radius} 0 ${large} 1 ${x2} ${y2} L${ix2} ${iy2} A${inner} ${inner} 0 ${large} 0 ${ix1} ${iy1} Z`;
}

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

janus.openui.register("Series", () => "");
janus.openui.register("Col", () => "");

janus.openui.register("BarChart", (props, ctx) => {
  const labels = strings(props.labels);
  const series = records(props.series);
  if (!labels.length || !series.length) return `<div class="janus-pack-test-chart"><div class="janus-pack-test-empty">No data.</div></div>`;
  const values = series.map(item => numbers(item.values));
  const stacked = props.variant === "stacked";
  const width = 320;
  const height = 180;
  const left = 30;
  const right = 10;
  const top = 18;
  const bottom = 40;
  const chartWidth = width - left - right;
  const chartHeight = height - top - bottom;
  const baseline = top + chartHeight;
  const max = stacked
    ? Math.max(...labels.map((_, index) => values.reduce((sum, row) => sum + Math.max(0, row[index] || 0), 0)), 1)
    : Math.max(...values.flat().map(value => Math.max(0, value || 0)), 1);
  const groupWidth = chartWidth / labels.length;
  const barWidth = Math.max(3, Math.min(26, (groupWidth * 0.62) / (stacked ? 1 : series.length)));
  let bars = "";
  labels.forEach((label, index) => {
    if (stacked) {
      let cumulative = 0;
      series.forEach((item, seriesIndex) => {
        const value = Math.max(0, values[seriesIndex][index] || 0);
        const barHeight = (value / max) * chartHeight;
        const x = left + index * groupWidth + (groupWidth - barWidth) / 2;
        const y = baseline - cumulative - barHeight;
        if (barHeight > 0) {
          bars += `<rect class="janus-series-${seriesIndex % 4}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}"><title>${ctx.escape(`${item.category}: ${ctx.formatNumber(value)}`)}</title></rect>`;
        }
        cumulative += barHeight;
      });
    } else {
      const groupStart = left + index * groupWidth + (groupWidth - barWidth * series.length) / 2;
      series.forEach((item, seriesIndex) => {
        const value = Math.max(0, values[seriesIndex][index] || 0);
        const barHeight = (value / max) * chartHeight;
        const x = groupStart + seriesIndex * barWidth;
        const y = baseline - barHeight;
        if (barHeight > 0) {
          bars += `<rect class="janus-series-${seriesIndex % 4}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(2, barWidth - 1).toFixed(1)}" height="${barHeight.toFixed(1)}"><title>${ctx.escape(`${item.category}: ${ctx.formatNumber(value)}`)}</title></rect>`;
        }
      });
    }
    bars += `<text class="janus-pack-test-chart-label" x="${(left + index * groupWidth + groupWidth / 2).toFixed(1)}" y="${(baseline + 16).toFixed(1)}" text-anchor="middle">${ctx.escape(shortLabel(label))}</text>`;
  });
  return `<div class="janus-pack-test-chart"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${ctx.escape("Bar chart")}"><line class="janus-pack-test-axis" x1="${left}" y1="${baseline}" x2="${width - right}" y2="${baseline}"/>${bars}</svg>${legend(series.map(item => item.category), ctx)}</div>`;
});

janus.openui.register("LineChart", (props, ctx) => {
  const labels = strings(props.labels);
  const series = records(props.series);
  if (!labels.length || !series.length) return `<div class="janus-pack-test-chart"><div class="janus-pack-test-empty">No data.</div></div>`;
  const values = series.map(item => numbers(item.values));
  const width = 320;
  const height = 180;
  const left = 30;
  const right = 10;
  const top = 18;
  const bottom = 40;
  const chartWidth = width - left - right;
  const chartHeight = height - top - bottom;
  const baseline = top + chartHeight;
  const max = Math.max(...values.flat().map(value => Math.max(0, value || 0)), 1);
  const step = labels.length > 1 ? chartWidth / (labels.length - 1) : 0;
  let paths = "";
  let dots = "";
  values.forEach((row, seriesIndex) => {
    let path = "";
    let penDown = false;
    row.forEach((value, index) => {
      if (value === null) {
        penDown = false;
        return;
      }
      const x = labels.length > 1 ? left + step * index : left + chartWidth / 2;
      const y = baseline - (Math.max(0, value) / max) * chartHeight;
      path += `${penDown ? " L" : " M"}${x.toFixed(1)} ${y.toFixed(1)}`;
      penDown = true;
      dots += `<circle class="janus-series-${seriesIndex % 4}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.5"><title>${ctx.escape(`${series[seriesIndex].category}: ${ctx.formatNumber(value)}`)}</title></circle>`;
    });
    if (path) paths += `<path class="janus-pack-test-line janus-series-${seriesIndex % 4}" d="${path.trim()}"/>`;
  });
  const labelText = labels.map((label, index) => {
    const x = labels.length > 1 ? left + step * index : left + chartWidth / 2;
    return `<text class="janus-pack-test-chart-label" x="${x.toFixed(1)}" y="${(baseline + 16).toFixed(1)}" text-anchor="middle">${ctx.escape(shortLabel(label))}</text>`;
  }).join("");
  return `<div class="janus-pack-test-chart"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${ctx.escape("Line chart")}"><line class="janus-pack-test-axis" x1="${left}" y1="${baseline}" x2="${width - right}" y2="${baseline}"/>${paths}${dots}${labelText}</svg>${legend(series.map(item => item.category), ctx)}</div>`;
});

janus.openui.register("PieChart", (props, ctx) => {
  const labels = strings(props.labels);
  const values = numbers(props.values).map(value => Math.max(0, value || 0));
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!labels.length || !values.length || total <= 0) return `<div class="janus-pack-test-chart"><div class="janus-pack-test-empty">No data.</div></div>`;
  const inner = props.variant === "donut" ? 26 : 0;
  let angle = -Math.PI / 2;
  let slices = "";
  values.forEach((value, index) => {
    const end = angle + (value / total) * Math.PI * 2;
    slices += `<path class="janus-series-${index % 4}" fill-rule="evenodd" d="${arcPath(60, 60, 46, inner, angle, end)}"><title>${ctx.escape(`${labels[index]}: ${ctx.formatNumber(value)}`)}</title></path>`;
    angle = end;
  });
  return `<div class="janus-pack-test-chart janus-pack-test-pie"><svg viewBox="0 0 120 120" role="img" aria-label="${ctx.escape("Pie chart")}">${slices}</svg>${legend(labels, ctx)}</div>`;
});

janus.openui.register("Table", (props, ctx) => {
  const columns = records(props.columns);
  if (!columns.length) return `<div class="janus-pack-test-empty">No data.</div>`;
  const data = columns.map(column => Array.isArray(column.data) ? column.data : column.data == null ? [] : [column.data]);
  const rows = Math.max(...data.map(column => column.length), 0);
  const head = columns.map(column => `<th>${ctx.escape(column.label)}</th>`).join("");
  let body = "";
  for (let row = 0; row < rows; row += 1) {
    body += `<tr>${data.map(column => {
      const cell = column[row];
      return `<td>${cell && typeof cell === "object" ? ctx.renderChildren(cell) : ctx.escape(cell ?? "")}</td>`;
    }).join("")}</tr>`;
  }
  return `<div class="janus-pack-test-table-wrap"><table class="janus-pack-test-table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
});
