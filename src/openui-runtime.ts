import { createQueryManager, createStore, evaluate, parseStructuredRules, validate } from "@openuidev/lang-core";
import type {
  ActionPlan,
  ActionStep,
  ASTNode,
  Library,
  MutationStatementInfo,
  ParsedRule,
  QueryManager,
  QueryStatementInfo,
  StateField,
  Store,
  ToolProvider
} from "@openuidev/lang-core";
import type { OpenUiDiagnostic } from "./openui";
import type { WidgetApi } from "./widget-api";
import { createVaultToolProvider } from "./openui-tools";
import { text } from "./text";

type RuleInput = ParsedRule[] | Record<string, unknown> | null | undefined;

function normalizeRules(rules: RuleInput): ParsedRule[] {
  if (Array.isArray(rules)) return rules;
  return parseStructuredRules(rules);
}

/** The subset of the form validation context the runtime exposes in Milestone A. */
export interface OpenUiFormValidation {
  errors: Record<string, string | undefined>;
  getFieldError(name: string): string | undefined;
  validateField(name: string, value: unknown, rules?: RuleInput): boolean;
  registerField(name: string, rules: RuleInput, getValue: () => unknown): void;
  unregisterField(name: string): void;
  validateForm(): boolean;
  clearFieldError(name: string): void;
}

/** Optional host bridges for content fidelity. */
export interface OpenUiMarkdownBridge {
  render(text: string): string;
  renderInline?(text: string): string;
  hydrate?(root: HTMLElement): void | Promise<void>;
  /** Drop placeholders from markup that was rendered but will never be hydrated. */
  discard?(markup: string): void;
}

export interface OpenUiHostBridges {
  markdown?: OpenUiMarkdownBridge;
  icon?: (name: string, category?: string) => string;
  highlight?: (code: string, language: string) => string;
  resolveAsset?: (src: string) => string;
  /** Handle clicks on host-rendered content such as internal links. */
  handleContentClick?: (event: MouseEvent) => boolean;
}

/** The pack-facing `ctx.openui` object. Keep this in sync with the v1 contract. */
export interface OpenUiRuntimeContext {
  version: 1;
  isStreaming: boolean;
  isQueryLoading: boolean;
  getState(name: string): unknown;
  setState(name: string, value: unknown): void;
  resetState(...names: string[]): void;
  getStateField<T>(name: string, value?: T): StateField<T>;
  run(
    action?: ActionPlan | ActionStep | RuntimeAction | null,
    options?: { userMessage?: string; formName?: string }
  ): void | Promise<void>;
  getFormName(): string | undefined;
  beginForm(name: string): void;
  endForm(): void;
  getFieldValue(formName: string | undefined, name: string): unknown;
  setFieldValue(
    formName: string | undefined,
    componentType: string | undefined,
    name: string,
    value: unknown,
    shouldTriggerSaveCallback?: boolean
  ): void;
  setDefaultValue(args: {
    formName?: string;
    componentType?: string;
    name: string;
    existingValue: unknown;
    defaultValue: unknown;
    shouldTriggerSaveCallback?: boolean;
  }): void;
  formValidation: OpenUiFormValidation | null;
  markdown?: OpenUiMarkdownBridge;
  icon?: (name: string, category?: string) => string;
  highlight?: (code: string, language: string) => string;
  resolveAsset?: (src: string) => string;
}

/** Legacy JSON action shape accepted by lang-core, kept for compatibility. */
interface RuntimeAction {
  type: string;
  [key: string]: unknown;
}

/** Namespace for OpenUI state kept in the plugin's existing per-block state store. */
export const OPENUI_STATE_PREFIX = "openui:";

/** The plugin's existing per-block state store, used for `$variables`. */
export interface OpenUiStateAccessor {
  get(key: string): unknown;
  set(key: string, value: unknown): void | boolean;
  has?(key: string): boolean;
  keys?(): string[];
  delete?(key: string): void | boolean;
}

/** Block config keys that can be written as `$name` in a program. */
const VARIABLE_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;

export interface OpenUiRuntimeOptions {
  defaults?: Record<string, unknown>;
  /** The block's config lines; each valid key is available as `$key`. */
  config?: Record<string, unknown>;
  /** Read-only `$widget` and `$sourcePath`. */
  context?: { widget: string; sourcePath: string };
  library?: Library;
  host?: OpenUiHostBridges;
  state?: OpenUiStateAccessor;
  onDiagnostic?: (diagnostic: OpenUiDiagnostic) => void;
  openUrl?: (url: string) => void;
  confirmExternal?: (url: string) => boolean | Promise<boolean>;
  /** `Query(...)` statements of the parsed program. */
  queryStatements?: QueryStatementInfo[];
  /** `Mutation(...)` statements of the parsed program. */
  mutationStatements?: MutationStatementInfo[];
}

export interface OpenExternalUrlOptions {
  openUrl?: (url: string) => void;
  confirmExternal?: (url: string) => boolean | Promise<boolean>;
  report?: (code: string, message: string) => void;
}

/**
 * Apply the host URL policy once, for `@OpenUrl` and for external links in rendered
 * Markdown. Only http(s) is allowed and the user confirms before opening.
 */
export async function openExternalUrl(
  raw: string,
  options: OpenExternalUrlOptions = {}
): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    options.report?.("invalid-url", `OpenURL ignored an invalid URL: ${raw}`);
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    options.report?.("unsupported-url", `OpenURL only allows http and https, not ${url.protocol}`);
    return false;
  }
  const confirmed = options.confirmExternal
    ? await options.confirmExternal(url.href)
    : typeof window !== "undefined" && typeof window.confirm === "function"
      ? window.confirm(`Open ${url.href}?`)
      : true;
  if (!confirmed) return false;
  if (options.openUrl) {
    options.openUrl(url.href);
  } else if (typeof window !== "undefined" && typeof window.open === "function") {
    window.open(url.href, "_blank", "noopener,noreferrer");
  }
  return true;
}

export interface OpenUiRuntimeHandle {
  openui: OpenUiRuntimeContext;
  store: Store;
  subscribe(listener: () => void): () => void;
  handleContentClick?: (event: MouseEvent) => boolean;
  /** Evaluate `Query(...)` results and `Mutation(...)` state for `evaluateRoot`. */
  resolveRef(name: string): unknown;
  /** Connect the vault tools and start running queries. Call once, when the block mounts. */
  bindVault(api: WidgetApi): void;
  dispose(): void;
}

/** Vault events that can change what a query returns. */
const VAULT_EVENTS = ["modify", "create", "delete", "rename", "metadata"] as const;
const QUERY_REFRESH_DEBOUNCE_MS = 250;

const EMPTY_LIBRARY = { components: {} } as unknown as Library;

function stepsOf(action?: ActionPlan | ActionStep | RuntimeAction | null): ActionStep[] {
  if (!action || typeof action !== "object") return [];
  const plan = action as { steps?: unknown };
  if (Array.isArray(plan.steps)) return plan.steps as ActionStep[];
  if (typeof (action as RuntimeAction).type === "string") return [action as ActionStep];
  return [];
}

interface FieldEntry {
  value: unknown;
  componentType?: string;
}

interface RegisteredField {
  rules: ParsedRule[];
  getValue: () => unknown;
}

interface FormContext extends OpenUiFormValidation {
  formName: string;
  registered: Map<string, RegisteredField>;
}

function fieldKey(formName: string | undefined, name: string): string {
  return `${formName ?? ""}\u0000${name}`;
}

function sameValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => Object.is(value, right[index]));
  }
  if (
    left && right && typeof left === "object" && typeof right === "object"
    && !Array.isArray(left) && !Array.isArray(right)
  ) {
    const leftKeys = Object.keys(left);
    const rightKeys = Object.keys(right);
    return leftKeys.length === rightKeys.length
      && leftKeys.every(key => Object.is((left as Record<string, unknown>)[key], (right as Record<string, unknown>)[key]));
  }
  return false;
}

/**
 * Create the per-block `ctx.openui` runtime: state and bindings, local actions, and the
 * form field store with per-form validation.
 */
export function createOpenUiRuntime(options: OpenUiRuntimeOptions = {}): OpenUiRuntimeHandle {
  const defaults = { ...(options.defaults ?? {}) };
  // Config lines override the program's declared defaults.
  const configValues: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(options.config ?? {})) {
    if (VARIABLE_KEY.test(key) && value !== undefined && value !== null) configValues[`$${key}`] = value;
  }
  Object.assign(defaults, configValues);
  const contextValues: Record<string, unknown> = options.context
    ? { $widget: options.context.widget, $sourcePath: options.context.sourcePath }
    : {};
  Object.assign(defaults, contextValues);
  const state = options.state;
  const persisted: Record<string, unknown> = {};
  if (state) {
    const storedKeys = state.keys?.() ?? [];
    if (storedKeys.length) {
      for (const storageKey of storedKeys) {
        if (!storageKey.startsWith(OPENUI_STATE_PREFIX)) continue;
        const key = storageKey.slice(OPENUI_STATE_PREFIX.length);
        try {
          const found = typeof state.has === "function"
            ? state.has(storageKey)
            : state.get(storageKey) !== null;
          if (found) persisted[key] = state.get(storageKey);
        } catch {
          // A value the state store rejects simply falls back to the declared default.
        }
      }
    } else {
      for (const key of Object.keys(defaults)) {
        const storageKey = OPENUI_STATE_PREFIX + key;
        try {
          const found = typeof state.has === "function"
            ? state.has(storageKey)
            : state.get(storageKey) !== null;
          if (found) persisted[key] = state.get(storageKey);
        } catch {
          // A value the state store rejects simply falls back to the declared default.
        }
      }
    }
  }
  const store = createStore();
  store.initialize(defaults, persisted);
  // The note is the source of truth for config and context: they win over remembered values.
  for (const [key, value] of Object.entries({ ...configValues, ...contextValues })) store.set(key, value);
  let lastSnapshot = store.getSnapshot();
  const library = options.library ?? EMPTY_LIBRARY;

  const persist = (): void => {
    if (!state) return;
    const snapshot = store.getSnapshot();
    for (const [key, value] of Object.entries(snapshot)) {
      if (
        Object.prototype.hasOwnProperty.call(lastSnapshot, key)
        && sameValue(lastSnapshot[key], value)
      ) continue;
      try {
        if (value === undefined) state.delete?.(OPENUI_STATE_PREFIX + key);
        else state.set(OPENUI_STATE_PREFIX + key, value);
      } catch {
        // Non-serializable or oversized state stays in memory for this block.
      }
    }
    for (const key of Object.keys(lastSnapshot)) {
      if (Object.prototype.hasOwnProperty.call(snapshot, key)) continue;
      try {
        state.delete?.(OPENUI_STATE_PREFIX + key);
      } catch {
        // Ignore a store that cannot delete keys.
      }
    }
    lastSnapshot = snapshot;
  };

  const fields = new Map<string, FieldEntry>();
  const forms = new Map<string, FormContext>();
  const formStack: string[] = [];
  const listeners = new Set<() => void>();
  const notify = (): void => {
    for (const listener of [...listeners]) listener();
  };

  const getFormName = (): string | undefined =>
    formStack.length ? formStack[formStack.length - 1] : undefined;

  const getFieldValue = (formName: string | undefined, name: string): unknown =>
    fields.get(fieldKey(formName ?? getFormName(), name))?.value;

  const setFieldValue = (
    formName: string | undefined,
    componentType: string | undefined,
    name: string,
    value: unknown,
    _shouldTriggerSaveCallback = false
  ): void => {
    const form = formName ?? getFormName();
    const key = fieldKey(form, name);
    const current = fields.get(key);
    if (current && sameValue(current.value, value)) {
      if (componentType && current.componentType !== componentType) current.componentType = componentType;
      return;
    }
    fields.set(key, { value, componentType });
  };

  const getFormContext = (formName: string): FormContext => {
    const existing = forms.get(formName);
    if (existing) return existing;
    const errors: Record<string, string | undefined> = {};
    const registered = new Map<string, RegisteredField>();
    const setError = (name: string, error: string | undefined): void => {
      if (errors[name] === error) return;
      if (error) errors[name] = error;
      else delete errors[name];
      notify();
    };
    const context: FormContext = {
      formName,
      errors,
      registered,
      getFieldError: name => errors[name],
      validateField: (name, value, rules) => {
        const parsed = rules === undefined ? registered.get(name)?.rules ?? [] : normalizeRules(rules);
        const error = validate(value, parsed);
        setError(name, error);
        return !error;
      },
      registerField: (name, rules, getValue) => {
        registered.set(name, { rules: normalizeRules(rules), getValue });
      },
      unregisterField: name => {
        registered.delete(name);
        setError(name, undefined);
      },
      validateForm: () => {
        let valid = true;
        for (const [name, field] of registered) {
          const value = typeof field.getValue === "function"
            ? field.getValue()
            : getFieldValue(formName, name);
          const error = validate(value, field.rules);
          if (error) valid = false;
          setError(name, error);
        }
        return valid;
      },
      clearFieldError: name => setError(name, undefined)
    };
    forms.set(formName, context);
    return context;
  };

  const beginForm = (name: string): void => {
    formStack.push(name);
    getFormContext(name);
  };

  const endForm = (): void => {
    formStack.pop();
  };

  const setDefaultValue = (args: {
    formName?: string;
    componentType?: string;
    name: string;
    existingValue: unknown;
    defaultValue: unknown;
    shouldTriggerSaveCallback?: boolean;
  }): void => {
    if (args.defaultValue === undefined) return;
    const form = args.formName ?? getFormName();
    if (args.existingValue !== undefined || fields.has(fieldKey(form, args.name))) return;
    setFieldValue(
      args.formName,
      args.componentType,
      args.name,
      args.defaultValue,
      args.shouldTriggerSaveCallback
    );
    notify();
  };

  const report = (code: string, message: string): void => {
    options.onDiagnostic?.({
      source: "runtime",
      code,
      message
    });
  };

  const hasKey = (key: string): boolean =>
    Object.prototype.hasOwnProperty.call(defaults, key) || store.get(key) !== undefined;

  /** `$count` and `count` name the same state; prefer the declared `$` form. */
  const keyFor = (name: string): string => {
    if (name.startsWith("$")) return name;
    if (hasKey(`$${name}`)) return `$${name}`;
    if (hasKey(name)) return name;
    return `$${name}`;
  };

  const getState = (name: string): unknown => store.get(keyFor(name));

  const setState = (name: string, value: unknown): void => {
    store.set(keyFor(name), value);
  };

  const resetState = (...names: string[]): void => {
    if (names.length === 0) {
      const snapshot = store.getSnapshot();
      for (const key of Object.keys(snapshot)) {
        store.set(key, Object.prototype.hasOwnProperty.call(defaults, key) ? defaults[key] : undefined);
      }
      return;
    }
    for (const name of names) {
      const key = keyFor(name);
      store.set(key, Object.prototype.hasOwnProperty.call(defaults, key) ? defaults[key] : undefined);
    }
  };

  const getStateField = <T>(name: string, value?: T): StateField<T> => {
    const key = keyFor(name);
    const current = store.get(key);
    return {
      name,
      value: (current !== undefined ? current : value) as T,
      isReactive: Object.prototype.hasOwnProperty.call(defaults, key),
      setValue: next => store.set(key, next)
    };
  };

  const queryStatements = options.queryStatements ?? [];
  const mutationStatements = options.mutationStatements ?? [];
  const mutationIds = new Set(mutationStatements.map(statement => statement.statementId));
  let boundTools: ToolProvider | null = null;
  let boundDisposers: Array<() => void> = [];
  let refreshTimer: ReturnType<typeof setTimeout> | null = null;
  const reportedErrors = new Set<string>();

  // The manager exists from the start so the first render shows each query's defaults.
  // Nothing is fetched until bindVault() activates it.
  let markVaultReady: () => void = () => undefined;
  const vaultReady = new Promise<void>(resolve => {
    markVaultReady = resolve;
  });
  const queryManager: QueryManager | null = queryStatements.length || mutationStatements.length
    ? createQueryManager({
        // Calls wait for bindVault(): the first render happens before the widget API exists.
        callTool: async (toolName, args) => {
          await vaultReady;
          if (!boundTools) throw new Error("Vault tools are not connected.");
          return boundTools.callTool(toolName, args);
        }
      })
    : null;

  const resolveRef = (name: string): unknown => {
    if (!queryManager) return undefined;
    if (mutationIds.has(name)) return queryManager.getMutationResult(name) ?? { status: "idle" };
    return queryManager.getResult(name);
  };

  const evalContext = {
    getState: (name: string) => getState(name),
    resolveRef
  };

  const evaluateQueries = (): void => {
    if (!queryManager || !queryStatements.length) return;
    try {
      queryManager.evaluateStatements(queryStatements, evalContext);
    } catch (error) {
      report("query-error", `A query could not be evaluated: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const reportQueryErrors = (): void => {
    if (!queryManager) return;
    for (const error of queryManager.getSnapshot().__openui_errors ?? []) {
      const message = error.message;
      if (reportedErrors.has(message)) continue;
      reportedErrors.add(message);
      report("tool-error", message);
    }
  };

  if (queryManager) {
    try {
      queryManager.registerMutations(
        mutationStatements.map(statement => ({
          statementId: statement.statementId,
          toolName: text(evaluate(statement.toolAST as ASTNode, evalContext, { library }))
        }))
      );
    } catch (error) {
      report("mutation-error", `A mutation could not be registered: ${error instanceof Error ? error.message : String(error)}`);
    }
    evaluateQueries();
  }

  const bindVault = (api: WidgetApi): void => {
    if (!queryManager || boundTools) return;
    boundTools = createVaultToolProvider(api, {
      onConfigSet: patch => {
        for (const [key, value] of Object.entries(patch)) {
          if (!VARIABLE_KEY.test(key)) continue;
          store.set(`$${key}`, value === null ? defaults[`$${key}`] : value);
        }
      }
    });
    const scheduleRefresh = (): void => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshTimer = null;
        queryManager.invalidate();
      }, QUERY_REFRESH_DEBOUNCE_MS);
    };
    for (const name of VAULT_EVENTS) boundDisposers.push(api.events.on(name, scheduleRefresh));
    boundDisposers.push(queryManager.subscribe(() => {
      reportQueryErrors();
      notify();
    }));
    queryManager.activate();
    markVaultReady();
    notify();
  };

  /** Run one `@Run(...)` target. Returns false when a mutation failed so the plan halts. */
  const runStatement = async (statementId: string, refType: "query" | "mutation"): Promise<boolean> => {
    if (!queryManager || !boundTools) {
      report("tool-error", "Vault tools are not connected yet.");
      return false;
    }
    if (refType === "query") {
      queryManager.invalidate([statementId]);
      return true;
    }
    const statement = mutationStatements.find(item => item.statementId === statementId);
    if (!statement) {
      report("mutation-error", `Unknown mutation "${statementId}".`);
      return false;
    }
    const args = evaluate(statement.argsAST as ASTNode, evalContext, { library });
    const ok = await queryManager.fireMutation(
      statementId,
      args && typeof args === "object" && !Array.isArray(args) ? args as Record<string, unknown> : {}
    );
    if (!ok) {
      const failure = queryManager.getMutationResult(statementId)?.error;
      const detail = failure instanceof Error ? failure.message : text(failure) || "unknown error";
      report("mutation-error", `Mutation ${statementId} failed: ${detail}`);
    }
    return ok;
  };

  const openUrl = (raw: string): Promise<boolean> =>
    openExternalUrl(raw, {
      openUrl: options.openUrl,
      confirmExternal: options.confirmExternal,
      report
    });

  const run = async (
    action?: ActionPlan | ActionStep | RuntimeAction | null,
    runOptions?: { userMessage?: string; formName?: string }
  ): Promise<void> => {
    const steps = stepsOf(action);
    if (steps.length === 0) {
      if (action) {
        report(
          "unsupported-action",
          runOptions?.userMessage
            ? `The action "${runOptions.userMessage}" has no steps yet.`
            : "This action has no steps yet."
        );
      }
      return;
    }
    const formName = runOptions?.formName ?? getFormName();
    const requiresValidation = steps.some(step =>
      step.type === "continue_conversation" || step.type === "run" || step.type === "custom_action"
    );
    if (requiresValidation && formName !== undefined) {
      const validation = getFormContext(formName);
      if (!validation.validateForm()) return;
    } else if (requiresValidation) {
      report(
        "missing-form",
        "This action needs a form context but no form name was supplied; validation was skipped."
      );
    }
    for (const step of steps) {
      try {
        switch (step.type) {
          case "set":
            store.set(keyFor(step.target), evaluate(step.valueAST, evalContext, { library }));
            break;
          case "reset":
            resetState(...step.targets);
            break;
          case "open_url":
            await openUrl(step.url);
            break;
          case "continue_conversation":
            report("unsupported-action", "Sending a message to the assistant is not available yet.");
            break;
          case "run":
            if (!(await runStatement(step.statementId, step.refType))) return;
            break;
          case "custom_action":
            report("unsupported-action", `The action "${step.name}" is not available yet.`);
            break;
          default:
            report("unsupported-action", `The action step "${String((step as RuntimeAction).type)}" is not available yet.`);
        }
      } catch (error) {
        report(
          "runtime-error",
          `An action step failed: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
  };

  const openui: OpenUiRuntimeContext = {
    version: 1,
    isStreaming: false,
    get isQueryLoading() {
      if (!queryManager || !queryStatements.length) return false;
      return !boundTools || queryManager.isAnyLoading();
    },
    getState,
    setState,
    resetState,
    getStateField,
    run,
    getFormName,
    beginForm,
    endForm,
    getFieldValue,
    setFieldValue,
    setDefaultValue,
    get formValidation() {
      const formName = getFormName();
      return formName === undefined ? null : getFormContext(formName);
    },
    markdown: options.host?.markdown,
    icon: options.host?.icon,
    highlight: options.host?.highlight,
    resolveAsset: options.host?.resolveAsset
  };

  const unsubscribeStore = store.subscribe(() => {
    persist();
    // Query arguments may read $variables; the manager only refetches when they changed.
    evaluateQueries();
    notify();
  });

  return {
    openui,
    store,
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    handleContentClick: options.host?.handleContentClick,
    resolveRef,
    bindVault,
    dispose: () => {
      persist();
      unsubscribeStore();
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = null;
      for (const dispose of boundDisposers) dispose();
      boundDisposers = [];
      boundTools = null;
      markVaultReady();
      queryManager?.dispose();
      listeners.clear();
      fields.clear();
      forms.clear();
      formStack.length = 0;
      store.dispose();
    }
  };
}
