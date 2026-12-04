import { createLibrary, createParser, defineComponent } from "@openuidev/lang-core";
import { z } from "zod/v4";

/**
 * Janus' deliberately small OpenUI component vocabulary.
 *
 * OpenUI supplies the language parser and schema validation. Janus owns the
 * actual DOM renderer so generated interfaces remain native to its Shadow DOM.
 */
const Heading = defineComponent({
  name: "Heading",
  description: "A heading. Provide its text as the first argument.",
  component: null,
  props: z.object({ text: z.string() })
});
const Text = defineComponent({
  name: "Text",
  description: "A paragraph of text. Provide its text as the first argument.",
  component: null,
  props: z.object({ text: z.string() })
});
const Metric = defineComponent({
  name: "Metric",
  description: "A labelled metric with a prominent value.",
  component: null,
  props: z.object({ label: z.string(), value: z.union([z.string(), z.number()]) })
});
const Badge = defineComponent({
  name: "Badge",
  description: "A compact status label.",
  component: null,
  props: z.object({ text: z.string() })
});
const BarChart = defineComponent({
  name: "BarChart",
  description: "A vertical bar chart. Pass a title, numeric values, and optional labels.",
  component: null,
  props: z.object({
    title: z.string(),
    values: z.array(z.number()),
    labels: z.array(z.string()).optional()
  })
});
const LineChart = defineComponent({
  name: "LineChart",
  description: "A line chart. Pass a title, numeric values, and optional labels.",
  component: null,
  props: z.object({
    title: z.string(),
    values: z.array(z.number()),
    labels: z.array(z.string()).optional()
  })
});
const DonutChart = defineComponent({
  name: "DonutChart",
  description: "A ring chart for one value out of a total. Total defaults to 100.",
  component: null,
  props: z.object({
    title: z.string(),
    value: z.number(),
    total: z.number().optional()
  })
});
const Sparkline = defineComponent({
  name: "Sparkline",
  description: "A compact trend line. Pass a label and numeric values.",
  component: null,
  props: z.object({
    label: z.string(),
    values: z.array(z.number())
  })
});

const leafChildren = z.union([
  Heading.ref,
  Text.ref,
  Metric.ref,
  Badge.ref,
  BarChart.ref,
  LineChart.ref,
  DonutChart.ref,
  Sparkline.ref
]);
const Card = defineComponent({
  name: "Card",
  description: "A bordered card with a title and child components. Pass an empty title to omit the heading.",
  component: null,
  props: z.object({
    title: z.string(),
    children: z.array(leafChildren).optional()
  })
});
const Row = defineComponent({
  name: "Row",
  description: "A horizontal layout containing child components.",
  component: null,
  props: z.object({
    children: z.array(z.union([
      Heading.ref,
      Text.ref,
      Metric.ref,
      Badge.ref,
      BarChart.ref,
      LineChart.ref,
      DonutChart.ref,
      Sparkline.ref,
      Card.ref
    ])).optional()
  })
});
const Stack = defineComponent({
  name: "Stack",
  description: "A vertical layout containing child components.",
  component: null,
  props: z.object({
    children: z.array(z.union([
      Heading.ref,
      Text.ref,
      Metric.ref,
      Badge.ref,
      BarChart.ref,
      LineChart.ref,
      DonutChart.ref,
      Sparkline.ref,
      Card.ref,
      Row.ref
    ])).optional()
  })
});
const JanusRoot = defineComponent({
  name: "JanusRoot",
  description: "The root container for a Janus note widget. Pass an empty title to omit the heading.",
  component: null,
  props: z.object({
    title: z.string(),
    children: z.array(z.union([
      Heading.ref,
      Text.ref,
      Metric.ref,
      Badge.ref,
      BarChart.ref,
      LineChart.ref,
      DonutChart.ref,
      Sparkline.ref,
      Card.ref,
      Row.ref,
      Stack.ref
    ])).optional()
  })
});

const components = [
  JanusRoot,
  Stack,
  Row,
  Card,
  Heading,
  Text,
  Metric,
  Badge,
  BarChart,
  LineChart,
  DonutChart,
  Sparkline
];

export const JANUS_OPENUI_LIBRARY = createLibrary({
  components,
  root: "JanusRoot",
  id: "janus-openui"
});

const parser = createParser(JANUS_OPENUI_LIBRARY.toJSONSchema(), "JanusRoot");

export interface OpenUiRenderResult {
  markup: string;
  errors: string[];
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character] ?? character);
}

function finiteValues(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.map(item => Number(item)).filter(item => Number.isFinite(item));
}

function textValues(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(item => String(item ?? ""));
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
}

function shortLabel(value: string, max = 10): string {
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function chartPanel(title: unknown, body: string): string {
  return `<section class="janus-openui-chart"><h3>${escapeHtml(title)}</h3>${body}</section>`;
}

function renderBarChart(props: Record<string, unknown>): string {
  const values = finiteValues(props.values);
  if (!values.length) return chartPanel(props.title, `<p class="janus-openui-text">No data.</p>`);
  const labels = textValues(props.labels);
  const width = 320;
  const height = 170;
  const left = 30;
  const right = 12;
  const top = 18;
  const bottom = 40;
  const chartWidth = width - left - right;
  const chartHeight = height - top - bottom;
  const baseline = top + chartHeight;
  const max = Math.max(...values, 0) || 1;
  const step = chartWidth / values.length;
  const barWidth = Math.max(6, Math.min(30, step * 0.56));
  const bars = values.map((value, index) => {
    const barHeight = Math.max(2, (Math.max(0, value) / max) * chartHeight);
    const x = left + step * index + (step - barWidth) / 2;
    const y = baseline - barHeight;
    const label = labels[index] ?? "";
    const title = `${label ? `${label}: ` : ""}${formatNumber(value)}`;
    const labelText = label
      ? `<text class="janus-openui-chart-label" x="${(x + barWidth / 2).toFixed(1)}" y="${(baseline + 16).toFixed(1)}" text-anchor="middle">${escapeHtml(shortLabel(label))}</text>`
      : "";
    return `<g><title>${escapeHtml(title)}</title><rect class="janus-openui-bar" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${barHeight.toFixed(1)}" rx="3"/><text class="janus-openui-chart-value" x="${(x + barWidth / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle">${escapeHtml(formatNumber(value))}</text>${labelText}</g>`;
  }).join("");
  return chartPanel(
    props.title,
    `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(props.title)} bar chart"><title>${escapeHtml(props.title)}</title><line class="janus-openui-chart-grid" x1="${left}" y1="${baseline}" x2="${width - right}" y2="${baseline}"/>${bars}</svg>`
  );
}

function renderLineChart(props: Record<string, unknown>): string {
  const values = finiteValues(props.values);
  if (!values.length) return chartPanel(props.title, `<p class="janus-openui-text">No data.</p>`);
  const labels = textValues(props.labels);
  const width = 320;
  const height = 170;
  const left = 30;
  const right = 12;
  const top = 18;
  const bottom = 40;
  const chartWidth = width - left - right;
  const chartHeight = height - top - bottom;
  const baseline = top + chartHeight;
  const max = Math.max(...values, 0) || 1;
  const step = values.length > 1 ? chartWidth / (values.length - 1) : 0;
  const points = values.map((value, index) => ({
    x: values.length > 1 ? left + step * index : left + chartWidth / 2,
    y: baseline - (Math.max(0, value) / max) * chartHeight
  }));
  const coords = points.map(point => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`);
  const line = `M${coords.join(" L")}`;
  const area = `M${coords[0]} L${coords.slice(1).join(" L")} L${points[points.length - 1].x.toFixed(1)} ${baseline} L${points[0].x.toFixed(1)} ${baseline} Z`;
  const dots = points.map((point, index) => {
    const label = labels[index] ?? "";
    const title = `${label ? `${label}: ` : ""}${formatNumber(values[index])}`;
    return `<circle class="janus-openui-dot" cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="2.5"><title>${escapeHtml(title)}</title></circle>`;
  }).join("");
  const labelText = points.map((point, index) => labels[index]
    ? `<text class="janus-openui-chart-label" x="${point.x.toFixed(1)}" y="${(baseline + 16).toFixed(1)}" text-anchor="middle">${escapeHtml(shortLabel(labels[index]))}</text>`
    : "").join("");
  return chartPanel(
    props.title,
    `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(props.title)} line chart"><title>${escapeHtml(props.title)}</title><line class="janus-openui-chart-grid" x1="${left}" y1="${baseline}" x2="${width - right}" y2="${baseline}"/><path class="janus-openui-area" d="${area}"/><path class="janus-openui-line" d="${line}"/>${dots}${labelText}</svg>`
  );
}

function renderDonutChart(props: Record<string, unknown>): string {
  const value = Number(props.value);
  const totalValue = Number(props.total);
  const total = Number.isFinite(totalValue) && totalValue > 0 ? totalValue : 100;
  const safeValue = Number.isFinite(value) ? Math.max(0, Math.min(total, value)) : 0;
  const fraction = total > 0 ? safeValue / total : 0;
  const percent = Math.round(fraction * 100);
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const dash = `${(fraction * circumference).toFixed(1)} ${circumference.toFixed(1)}`;
  return chartPanel(
    props.title,
    `<svg class="janus-openui-donut" viewBox="0 0 120 120" role="img" aria-label="${escapeHtml(props.title)} ${percent} percent"><title>${escapeHtml(props.title)}: ${percent}%</title><circle class="janus-openui-donut-track" cx="60" cy="60" r="${radius}"/><circle class="janus-openui-donut-value" cx="60" cy="60" r="${radius}" stroke-dasharray="${dash}" transform="rotate(-90 60 60)"/><text class="janus-openui-donut-text" x="60" y="65" text-anchor="middle">${percent}%</text><text class="janus-openui-chart-label" x="60" y="82" text-anchor="middle">${escapeHtml(formatNumber(safeValue))} / ${escapeHtml(formatNumber(total))}</text></svg>`
  );
}

function renderSparkline(props: Record<string, unknown>): string {
  const label = escapeHtml(props.label);
  const values = finiteValues(props.values);
  if (!values.length) {
    return `<span class="janus-openui-sparkline"><span class="janus-openui-sparkline-label">${label}</span><span class="janus-openui-text">No data.</span></span>`;
  }
  const width = 120;
  const height = 32;
  const pad = 3;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const points = values.map((value, index) => ({
    x: values.length > 1 ? pad + step * index : width / 2,
    y: span === 0 ? height / 2 : height - pad - ((value - min) / span) * (height - pad * 2)
  }));
  const coords = points.map(point => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return `<span class="janus-openui-sparkline"><span class="janus-openui-sparkline-label">${label}</span><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${label} sparkline"><title>${label} sparkline</title><polyline class="janus-openui-line" points="${coords}"/><circle class="janus-openui-dot" cx="${last.x.toFixed(1)}" cy="${last.y.toFixed(1)}" r="2"/></svg></span>`;
}

function componentName(node: { type?: string; typeName?: string }): string | undefined {
  if (typeof node.typeName === "string") return node.typeName;
  return typeof node.type === "string" && node.type !== "element" ? node.type : undefined;
}

function renderNode(value: unknown, errors: string[]): string {
  if (value === null || value === undefined || typeof value === "boolean") return "";
  if (Array.isArray(value)) return value.map(child => renderNode(child, errors)).join("");
  if (typeof value !== "object") return escapeHtml(value);

  const node = value as { type?: string; typeName?: string; props?: Record<string, unknown> };
  const typeName = componentName(node);
  if (!typeName) {
    errors.push("An OpenUI node has no component name.");
    return "";
  }
  const props = node.props ?? {};
  const children = renderNode(props.children, errors);

  switch (typeName) {
    case "JanusRoot":
      return `<main class="janus-openui-root">${props.title ? `<h2>${escapeHtml(props.title)}</h2>` : ""}${children}</main>`;
    case "Stack":
      return `<div class="janus-openui-stack">${children}</div>`;
    case "Row":
      return `<div class="janus-openui-row">${children}</div>`;
    case "Card":
      return `<section class="janus-openui-card">${props.title ? `<h3>${escapeHtml(props.title)}</h3>` : ""}${children}</section>`;
    case "Heading":
      return `<h3 class="janus-openui-heading">${escapeHtml(props.text)}</h3>`;
    case "Text":
      return `<p class="janus-openui-text">${escapeHtml(props.text)}</p>`;
    case "Metric":
      return `<div class="janus-openui-metric"><span>${escapeHtml(props.label)}</span><strong>${escapeHtml(props.value)}</strong></div>`;
    case "Badge":
      return `<span class="janus-openui-badge">${escapeHtml(props.text)}</span>`;
    case "BarChart":
      return renderBarChart(props);
    case "LineChart":
      return renderLineChart(props);
    case "DonutChart":
      return renderDonutChart(props);
    case "Sparkline":
      return renderSparkline(props);
    default:
      errors.push(`OpenUI component ${typeName} is not supported by the Janus renderer.`);
      return "";
  }
}

export function renderOpenUi(source: string): OpenUiRenderResult {
  let result: ReturnType<typeof parser.parse>;
  try {
    result = parser.parse(source);
  } catch (error) {
    return {
      markup: "",
      errors: [`OpenUI could not parse this program: ${error instanceof Error ? error.message : String(error)}`]
    };
  }
  const errors = result.meta.errors
    .filter(error => error.severity !== "warning")
    .map(error => error.message);
  if (result.meta.incomplete) errors.push("The OpenUI program is incomplete.");
  if (result.meta.unresolved.length) {
    errors.push(`Unresolved OpenUI references: ${result.meta.unresolved.join(", ")}.`);
  }
  if (!result.root) {
    if (!errors.length) errors.push("OpenUI did not produce a JanusRoot component.");
    return { markup: "", errors };
  }
  const rootName = componentName(result.root);
  if (rootName !== "JanusRoot") {
    errors.push(`OpenUI root must be JanusRoot, not ${rootName ?? "(unknown)"}.`);
  }
  if (errors.length) return { markup: "", errors };
  const markup = renderNode(result.root, errors);
  if (errors.length) return { markup: "", errors };
  return { markup, errors };
}

export function openUiSystemPrompt(): string {
  return JANUS_OPENUI_LIBRARY.prompt({
    preamble: "Create a clear, compact interface for an Obsidian note. Use only Janus components.",
    examples: [
      'root = JanusRoot("Maintenance overview", [Stack([Metric("Open faults", 12), Badge("Needs attention")])])'
    ]
  });
}

export const JANUS_OPENUI_CSS = `
.janus-openui-root { display: grid; gap: 1rem; color: var(--text-normal); font-family: var(--font-text); font-size: var(--font-ui-small, .875rem); line-height: 1.45; }
.janus-openui-stack { display: grid; gap: .75rem; }
.janus-openui-row { display: flex; flex-wrap: wrap; gap: .75rem; align-items: stretch; }
.janus-openui-card { min-width: 0; flex: 1 1 14rem; padding: 1rem; border: 1px solid var(--background-modifier-border); border-radius: 8px; background: var(--background-secondary); }
.janus-openui-card h3, .janus-openui-chart h3, .janus-openui-root h2 { margin: 0 0 .65rem; }
.janus-openui-heading { margin: 0; }
.janus-openui-text { margin: 0; color: var(--text-muted); }
.janus-openui-metric { display: grid; gap: .25rem; min-width: 8rem; padding: .8rem 1rem; border: 1px solid var(--background-modifier-border); border-radius: 8px; background: var(--background-secondary); }
.janus-openui-metric span { color: var(--text-muted); font-size: var(--font-smaller); }
.janus-openui-metric strong { font-size: 1.65rem; line-height: 1.2; }
.janus-openui-badge { display: inline-flex; width: fit-content; padding: .2rem .55rem; border-radius: 999px; background: var(--background-modifier-hover); color: var(--text-normal); font-size: var(--font-smaller); }
.janus-openui-chart { display: grid; gap: .5rem; min-width: 0; flex: 1 1 16rem; padding: 1rem; border: 1px solid var(--background-modifier-border); border-radius: 8px; background: var(--background-secondary); }
.janus-openui-chart svg { display: block; width: 100%; height: auto; overflow: visible; }
.janus-openui-chart-grid { stroke: var(--background-modifier-border); stroke-width: 1; }
.janus-openui-chart-label { fill: var(--text-muted); font-family: var(--font-interface); font-size: 9px; }
.janus-openui-chart-value { fill: var(--text-normal); font-family: var(--font-interface); font-size: 9px; }
.janus-openui-bar { fill: var(--interactive-accent); }
.janus-openui-line { fill: none; stroke: var(--interactive-accent); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.janus-openui-area { fill: var(--interactive-accent); opacity: .12; }
.janus-openui-dot { fill: var(--interactive-accent); }
.janus-openui-chart .janus-openui-donut { width: auto; height: 10rem; max-width: 100%; margin: 0 auto; }
.janus-openui-donut-track { fill: none; stroke: var(--background-modifier-border); stroke-width: 10; }
.janus-openui-donut-value { fill: none; stroke: var(--interactive-accent); stroke-width: 10; stroke-linecap: round; }
.janus-openui-donut-text { fill: var(--text-normal); font-family: var(--font-interface); font-size: 20px; font-weight: 700; }
.janus-openui-sparkline { display: grid; gap: .2rem; min-width: 8rem; }
.janus-openui-sparkline-label { color: var(--text-muted); font-size: var(--font-smaller); }
.janus-openui-sparkline svg { display: block; width: 100%; height: 2rem; }
`;
