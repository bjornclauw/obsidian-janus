// Pinned fixture pack for the Janus OpenUI runtime tests. Renderer-only: every
// interactive control goes through `ctx.openui` and stays inert without it.
(function () {
  const register = janus.openui.register;

  const formOf = container => {
    const form = container && typeof container.closest === "function"
      ? container.closest("form.pinned-form")
      : null;
    return form ? form.getAttribute("data-form-name") || undefined : undefined;
  };

  const currentValue = (openui, formName, name, fallback) => {
    if (!openui) return fallback;
    const value = openui.getFieldValue(formName, name);
    return value === undefined || value === null ? fallback : value;
  };

  register("Stack", (props, ctx) =>
    `<div class="pinned-stack">${ctx.renderChildren(props.children)}</div>`);

  register("Counter", (props, ctx) =>
    `<p class="pinned-counter" data-count="${ctx.escape(props.value)}">${ctx.escape(props.value)}</p>`);

  register("TextContent", (props, ctx) => {
    const text = String(props.text ?? "");
    const markdown = ctx.openui && ctx.openui.markdown;
    return `<div class="pinned-text">${markdown ? markdown.render(text) : ctx.escape(text)}</div>`;
  });

  register("Image", (props, ctx) => {
    const raw = String(props.src ?? "");
    const src = ctx.openui && ctx.openui.resolveAsset ? ctx.openui.resolveAsset(raw) : raw;
    return `<img class="pinned-image" alt="${ctx.escape(props.alt)}" src="${ctx.escape(src)}">`;
  });

  register("CodeBlock", (props, ctx) => {
    const code = String(props.codeString ?? "");
    const language = String(props.language ?? "");
    const highlighted = ctx.openui && typeof ctx.openui.highlight === "function"
      ? ctx.openui.highlight(code, language)
      : "";
    return `<pre class="pinned-code"><code data-language="${ctx.escape(language)}">${highlighted || ctx.escape(code)}</code></pre>`;
  });

  register("Callout", (props, ctx) => {
    const description = String(props.description ?? "");
    const markdown = ctx.openui && ctx.openui.markdown;
    const text = markdown && typeof markdown.renderInline === "function"
      ? markdown.renderInline(description)
      : ctx.escape(description);
    return `<div class="pinned-callout" data-variant="${ctx.escape(props.variant)}">`
      + `<strong>${ctx.escape(props.title)}</strong>`
      + `<div class="pinned-callout-text">${text}</div>`
      + `</div>`;
  });

  register("Button", {
    render(props, ctx) {
      return `<button type="button" class="pinned-button" data-variant="${ctx.escape(props.variant || "primary")}">${ctx.escape(props.label)}</button>`;
    },
    mount(container, props, ctx) {
      const button = container.querySelector("button.pinned-button");
      const openui = ctx.openui;
      if (!button || !openui) return;
      const formName = formOf(container);
      const onClick = event => {
        event.preventDefault();
        if (!openui) return;
        let validation = openui.formValidation;
        if ((props.variant || "primary") === "primary" && formName && !validation
          && typeof openui.beginForm === "function") {
          openui.beginForm(formName);
          validation = openui.formValidation;
          openui.endForm();
        }
        if (formName && validation && typeof validation.validateForm === "function"
          && !validation.validateForm()) return;
        openui.run(props.action, { userMessage: String(props.label ?? ""), formName });
      };
      button.addEventListener("click", onClick);
      return () => button.removeEventListener("click", onClick);
    }
  });

  register("Form", {
    render(props, ctx) {
      const name = String(props.name ?? "form");
      const openui = ctx.openui;
      const renderContent = () =>
        ctx.renderChildren(props.fields) + (props.buttons ? ctx.renderChildren(props.buttons) : "");
      let content;
      if (openui && typeof openui.beginForm === "function") {
        openui.beginForm(name);
        try {
          content = renderContent();
        } finally {
          openui.endForm();
        }
      } else {
        content = renderContent();
      }
      return `<form class="pinned-form" data-form-name="${ctx.escape(name)}">${content}</form>`;
    },
    mount(container, props, ctx) {
      const form = container.querySelector("form.pinned-form");
      const openui = ctx.openui;
      if (!form || !openui) return;
      const formName = form.getAttribute("data-form-name") || String(props.name ?? "");
      const onSubmit = event => {
        event.preventDefault();
        if (!openui) return;
        if (typeof openui.beginForm === "function") openui.beginForm(formName);
        try {
          if (openui.formValidation && typeof openui.formValidation.validateForm === "function") {
            openui.formValidation.validateForm();
          }
        } finally {
          if (typeof openui.endForm === "function") openui.endForm();
        }
      };
      form.addEventListener("submit", onSubmit);
      return () => form.removeEventListener("submit", onSubmit);
    }
  });

  register("FormControl", {
    render(props, ctx) {
      const name = String(props.name ?? "");
      const formName = ctx.openui && ctx.openui.getFormName ? ctx.openui.getFormName() : undefined;
      const value = currentValue(ctx.openui, formName, name, props.defaultValue ?? "");
      const error = ctx.openui && ctx.openui.formValidation
        ? ctx.openui.formValidation.getFieldError(name)
        : undefined;
      return `<label class="pinned-field">`
        + `<span class="pinned-label">${ctx.escape(props.label)}</span>`
        + `<input class="pinned-input" data-field="${ctx.escape(name)}" type="text" value="${ctx.escape(value)}">`
        + (error ? `<span class="pinned-error" role="alert">${ctx.escape(error)}</span>` : "")
        + `</label>`;
    },
    mount(container, props, ctx) {
      const input = container.querySelector("input.pinned-input");
      const openui = ctx.openui;
      if (!input || !openui) return;
      const name = String(props.name ?? "");
      const formName = formOf(container);
      const validation = openui.formValidation;
      openui.setDefaultValue({
        formName,
        componentType: "Input",
        name,
        existingValue: undefined,
        defaultValue: props.defaultValue ?? ""
      });
      const initial = currentValue(openui, formName, name, props.defaultValue ?? "");
      openui.setFieldValue(formName, "Input", name, initial, false);
      input.value = String(currentValue(openui, formName, name, ""));
      if (validation && typeof validation.registerField === "function") {
        validation.registerField(
          name,
          props.rules ?? {},
          () => currentValue(openui, formName, name, "")
        );
      }
      const onInput = () => {
        openui.setFieldValue(formName, "Input", name, input.value, true);
        if (validation && typeof validation.validateField === "function") {
          validation.validateField(name, input.value, props.rules ?? {});
        }
      };
      input.addEventListener("input", onInput);
      return () => {
        input.removeEventListener("input", onInput);
      };
    }
  });
})();
