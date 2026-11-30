---
title: Organizing the Janus widget and skill catalogue
status: proposed
created: 2026-11-30
checked: 2026-11-30
---

# Organizing the Janus widget and skill catalogue

## Question

We want a second public repository that holds the Janus agent skill and sample widgets, and grows into an online catalogue where users can submit their own widgets. How should it be organized so it stays useful for people and agents, and does not become a security or maintenance problem?

## Recommendation

One public repository, **content-first and static**:

- `widgets/<id>/` holds a self-contained widget: `widget.json`, the three Janus files, a screenshot, a README and a changelog.
- `skills/` holds the Janus skills and an `index.json` that OpenCode can consume as an HTTP skill catalog.
- A script generates `catalog.json` from the widget manifests. The website and agents read the generated catalog; nobody hand-edits it.
- The site is a static build (Astro or Eleventy) with Pagefind search, deployed to GitHub Pages by GitHub Actions.
- Submissions are pull requests. CI validates structure; a maintainer reviews the code. There is no upload backend or account system.
- A live preview is deferred. The catalogue shows screenshots and source; the plugin picker gets a Catalog tab for browsing and installing reviewed widgets, after an explicit confirmation.
- The catalogue repository becomes the **source of truth** for the skills and public sample widgets. The plugin repository links to it instead of keeping duplicates.
- Widgets are treated as executable third-party code, not as harmless presets. The catalogue shows declared capabilities and a warning, and it does not imply that a listing is safe.

The two hard rules:

1. **Do not execute submitted widgets on the catalogue site or in CI.** Review the source and show screenshots. Installation happens inside the plugin, after review and explicit confirmation.
2. **Do not silently update a reviewed widget.** Every version is a reviewed change, with a version bump and a content hash.

## Verified facts that shape the design

### A widget catalogue distributes executable code

Janus renders plain HTML/CSS/JavaScript with full Obsidian/Electron privileges. The plugin's own documentation says the `ui` API guardrails are not a sandbox; widget code can use `app`, `require`, the network and the filesystem. This is a local fact from this repository: `README.md` (Security and limitations) and `skill/janus-widgets/references/security.md`. A catalogue therefore needs review, provenance and warnings in the same way an Obsidian community plugin or a Raycast extension does.

Obsidian's community plugin directory is fed by pull requests to `obsidianmd/obsidian-releases`, with developer policies and a review process before an entry is added. The store pulls `manifest.json` and `README.md` from the plugin repository and installs release assets: <https://github.com/obsidianmd/obsidian-releases> (checked 2026-11-30).

Raycast's store is a reviewed monorepo of extensions. Its submission requirements include metadata, a license, categories, screenshots, a README when setup is needed, and a changelog; it explicitly asks for source that can be reviewed and rejects opaque binaries: <https://developers.raycast.com/basics/prepare-an-extension-for-store> and <https://github.com/raycast/extensions> (checked 2026-11-30). The exact rules are Raycast-specific, but the pattern is relevant: a folder per item, metadata, review, screenshots, changelog.

### A machine-readable registry is better than scraping the site

shadcn/ui runs a code registry: a root `registry.json` lists items, each item has a schema with name, type, files, dependencies, categories and metadata; clients consume the JSON instead of the website. See <https://ui.shadcn.com/docs/registry>, <https://ui.shadcn.com/docs/registry/registry-json> and <https://ui.shadcn.com/docs/registry/registry-item-json> (checked 2026-11-30).

For Janus this matters because the catalogue is agent-facing. A generated `catalog.json` gives agents a stable list of widget ids, versions, files, hashes, capabilities and install paths. The HTML site is for humans; the JSON is the API.

### Static hosting is enough

GitHub Pages limits (checked 2026-11-30, <https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits>):

- source repositories have a recommended 1 GB limit;
- published sites may be no larger than 1 GB;
- deployments time out after 10 minutes;
- 100 GB per month soft bandwidth;
- a soft limit of 10 builds per hour, which does not apply when publishing with a custom GitHub Actions workflow.

The last point matters: a custom Pages workflow avoids the branch-build limit. GitHub documents the `actions/upload-pages-artifact` and `actions/deploy-pages` flow and the `github-pages` environment: <https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site> (checked 2026-11-30).

Pagefind builds a static search index from the generated HTML, with no server component: <https://pagefind.app/docs/> (checked 2026-11-30). That fits GitHub Pages.

If per-pull-request preview deployments are needed later, use a static host that supports them (Cloudflare Pages, Netlify); that is not required for v1.

### OpenCode already has an HTTP catalog format for skills

OpenCode discovers skills in local folders and in HTTP catalogs added to the `skills` array in `opencode.json`/`opencode.jsonc`. An HTTP catalog is a base URL with an `index.json` listing each skill, a version and its files; files are fetched from `<base-url>/<skill>/<file>`, paths must be same-origin, and the `version` must increase when files change: <https://opencode.ai/docs/skills/> (checked 2026-11-30).

That means the second repository can serve both:

- `skills/index.json` plus `skills/<id>/...` for one-line OpenCode installation (add the URL to `skills`), and
- the same skill folders copied into other agents' skills directories.

### Version numbers must mean something

Semantic Versioning defines MAJOR.MINOR.PATCH and requires a declared public API; released contents must not be modified: <https://semver.org/> (checked 2026-11-30). A catalogue of executable widgets needs a version and a changelog, and a review for every version. Janus itself is at `0.6.0` in `manifest.json` and has no separate `apiVersion` field yet; that is a compatibility gap to close before the catalogue promises stable compatibility.

## Proposed repository

```text
janus-catalog/
├── README.md
├── CONTRIBUTING.md
├── SECURITY.md
├── CODE_OF_CONDUCT.md
├── GOVERNANCE.md
├── LICENSE
├── catalog.json                 generated; do not edit
├── schema/
│   ├── widget.schema.json
│   └── catalog.schema.json
├── widgets/
│   └── weather/
│       ├── widget.json
│       ├── README.md
│       ├── index.html
│       ├── style.css
│       ├── script.js
│       ├── screenshot.png
│       └── CHANGELOG.md
├── skills/
│   ├── index.json               OpenCode HTTP catalog
│   ├── janus-quickstart/
│   │   └── SKILL.md
│   └── janus-widgets/
│       ├── SKILL.md
│       └── references/...
├── site/
│   ├── astro.config.mjs
│   └── src/...
├── scripts/
│   ├── new-widget.mjs
│   ├── validate.mjs
│   └── build-catalog.mjs
├── templates/
│   └── widget/...
└── .github/
    ├── workflows/validate.yml
    ├── workflows/pages.yml
    ├── PULL_REQUEST_TEMPLATE.md
    └── ISSUE_TEMPLATE/widget-request.yml
```

### Widgets

- One folder per widget, named exactly like its Janus widget id. The id must match Janus's existing rule: starts with a letter or digit, then letters, digits, `_` or `-`, up to 48 characters (`src/core.ts`). Use lowercase.
- The folder is the install unit. Copying `widgets/weather/` to `Janus/widgets/weather/` must be enough; no build step, no generated files inside the widget.
- `widget.json` is catalogue metadata, not Janus runtime config. It describes the widget and its capabilities.
- `screenshot.png` is required. Keep it under the site budget; a 16:10 image around 1200x750 is enough. Raycast's screenshot guidance (dimensions, no sensitive data, consistent background) is a useful editorial precedent, not a Janus requirement.
- `README.md` explains what it does, its config, network endpoints and any setup. `CHANGELOG.md` records versions.
- Official examples live in the same tree with `"maintainer": "janus"` (or `"official": true`), not in a separate parallel tree. A badge and filter distinguish them; the file layout stays uniform.

Proposed `widget.json`:

```json
{
  "$schema": "../../schema/widget.schema.json",
  "id": "weather",
  "title": "Weather",
  "description": "Current weather, hourly chart and a multi-day strip from Open-Meteo.",
  "author": { "name": "Bjorn", "github": "bjorn", "url": "https://example.com" },
  "license": "MIT",
  "version": "1.0.0",
  "janusApi": "1",
  "tags": ["weather", "api", "chart"],
  "official": true,
  "files": ["index.html", "style.css", "script.js"],
  "screenshot": "screenshot.png",
  "readme": "README.md",
  "block": {
    "example": "weather\ncity: Gent\nmin-height: 33rem",
    "config": [
      { "key": "city", "type": "string", "description": "Location name." },
      { "key": "units", "type": "string", "enum": ["metric", "imperial"], "default": "metric" }
    ]
  },
  "capabilities": {
    "network": ["https://api.open-meteo.com", "https://geocoding-api.open-meteo.com"],
    "vaultRead": false,
    "vaultWrite": false,
    "filesystem": false
  }
}
```

Notes:

- `id` is the install id and must be globally unique in the catalogue. CI rejects duplicates. Reserve official ids; a community widget that clashes must choose another id. This keeps `ui` blocks short and installation simple. The alternative, `author-widget`, avoids squatting but makes every block and folder longer; decide this explicitly before launch.
- `janus` is a semver range. Once Janus has a stable `apiVersion`, prefer that over the plugin version.
- `files` is explicit so CI can reject extra or missing files.
- `capabilities` is a declaration, not enforcement. The site displays it and reviewers verify it. A truthfully declared `network` list is more useful than a vague "uses the network".
- Do not put a maintainer-controlled `verified` flag in the contributor's file. A separate maintainers file or generated field in `catalog.json` is harder to self-certify.
- Keep secrets out of widgets. If a widget needs an API key, document how the user supplies it; do not ship keys.

### Generated catalog

`catalog.json` is generated from the widget folders and includes:

- schema version and generation date;
- per widget: id, title, description, author, license, version, Janus API range, tags, capabilities, official flag, folder path, screenshot path, file list with SHA-256, and the block example;
- a `removed` or `deprecated` list when needed.

`catalog.json` is the contract for agents and third-party clients. The site and search build from it.

### Skills

- Keep `janus-quickstart` and `janus-widgets` in `skills/`. They are self-contained; the catalogue is their source of truth.
- `skills/index.json` follows OpenCode's HTTP catalog format, with a version per skill. Increment it whenever files change; OpenCode caches by version.
- Users can add `https://<site>/skills/` to `opencode.json` `skills`, or copy the folders for other agents.
- Remove the duplicate copies from the plugin repository and link to the catalogue. Duplicated skills drift; two "current" versions are worse than one.
- Consider a third skill later, `janus-catalog`, that teaches an agent to search `catalog.json`, inspect the source and install a widget. Do not ship automatic installation in v1.

### Site

Static pages:

- `/` — featured/official widgets and recent additions.
- `/widgets/` — search and filters: tag, author, official/community, network use, Janus version.
- `/widgets/<id>/` — screenshot, description, version, license, capabilities, install steps, copyable `ui` block, file list and hashes, source link, changelog, review status.
- `/skills/` — install instructions for OpenCode and other agents.
- `/submit/` — contributor workflow and checklist.
- `/security/` — executable-code warning, review policy, reporting and removal.
- `/catalog.json`, `/skills/index.json`, `/llms.txt` — machine-readable endpoints.

Install instructions should be copy-paste:

```text
1. Copy widgets/weather/ to <vault>/Janus/widgets/weather/.
2. Add a ui block:
   weather
   city: Gent
   min-height: 33rem
```

Do not add a "download and auto-install" button. If a CLI is added later, it must show the source and hash before writing.

### Submission flow

1. Contributor forks the repository and runs the scaffold script, for example `npm run new -- --id my-widget`.
2. They add the widget files, `widget.json`, screenshot, README and changelog.
3. They run `npm run validate` and test the widget in a real vault.
4. They open a pull request using the template, signing off the DCO.
5. CI runs schema, file, id, syntax and build checks.
6. A maintainer reviews the code and metadata, then merges.
7. The Pages workflow rebuilds the site and `catalog.json`.

CI, which must not execute widget code:

- JSON Schema validation for `widget.json` and the generated catalog;
- folder name equals `id`, matches the Janus id rule, and is unique;
- required files exist and no unexpected files are present;
- `node --check script.js` for syntax; HTML/CSS static checks where practical;
- reject remote `<script src>`, `type="module"` and obviously opaque/minified bundles;
- require an SPDX license, a screenshot, a README and a changelog;
- verify the version increased when an existing widget changed;
- enforce size limits;
- build the catalogue and site, run Pagefind, check internal links.

Review is for behaviour, not just structure: network endpoints, vault writes, filesystem access, credential handling, license, accessibility, theme variables, print behaviour, and whether the description matches what the code does.

## Security model

This is the part to get right before inviting submissions.

- State plainly that widgets run with full privileges and that listing is not a security guarantee.
- Require readable source, a license and provenance. Reject obfuscated or minified-only submissions.
- Show declared capabilities and network endpoints on every widget page.
- Review every new widget and every version. A review badge means "a maintainer reviewed this version", not "safe".
- Store a reviewed snapshot with content hashes; do not merely link to a mutable third-party repository that can change after review.
- Do not auto-run widgets on the website and never run them in CI. There is no live preview for now; screenshots and source are the catalogue surface. Installation happens only in the plugin, after a confirmation.
- Treat pull requests as untrusted input: use `pull_request`, not `pull_request_target` with a checkout of the fork; keep `GITHUB_TOKEN` read-only; do not expose secrets; pin third-party actions by full commit SHA where possible. GitHub documents these risks and recommends least privilege and avoiding privileged triggers with untrusted code: <https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions> (checked 2026-11-30).
- Keep a removal policy and a private security-report channel. If a published widget is reported malicious, remove it, publish a note, and keep the id reserved so a new widget cannot silently take its place.
- Do not add analytics or download counts in v1. There is no account system and no data collection.

## Versioning and compatibility

- Every widget has a semver version and a changelog.
- Fixing a bug is a PATCH; adding compatible config or behaviour is MINOR; breaking config, block syntax or Janus API use is MAJOR.
- Released widget files should not be edited in place without a version bump. The catalogue should treat an update as a new reviewed version.
- The generated catalog includes SHA-256 hashes. The picker installer, a future CLI or an agent can verify what it downloads.
- Add a stable Janus `apiVersion` before the catalogue advertises compatibility ranges, and declare `janusApi` in each widget. Until then, a plugin-version range is an approximation, not a guarantee.
- Latest-only widget files with a changelog and hashes; older versions live in Git history.

## Licensing and governance

- Repository code, site and scripts: MIT is simple and compatible with the plugin repository's existing MIT license.
- Skills: MIT, or CC BY 4.0 if you prefer documentation licensing. Pick one and say it in the skill README.
- Widgets: each `widget.json` must declare an SPDX identifier such as `MIT`, `Apache-2.0` or `CC0-1.0`: <https://spdx.org/licenses/> (checked 2026-11-30, SPDX License List 3.29.0). Do not accept "no license".
- Use the Developer Certificate of Origin 1.1 with `git commit -s` rather than a CLA: <https://developercertificate.org/> (checked 2026-11-30).
- Add `CODE_OF_CONDUCT.md` (Contributor Covenant) and `GOVERNANCE.md` naming maintainers, review expectations and removal authority.
- Do not imply endorsement of community widgets. Keep the Janus name and visual identity distinct from third-party listings.

## Phases

**Phase 0 — curated catalogue (no submissions yet)**

- Create the repository and move the skills and official sample widgets there.
- Add schema, scaffold/validate/catalog scripts, site, Pagefind, Pages workflow.
- Publish `catalog.json` and `skills/index.json`.
- Update the plugin repository README to link to the catalogue and remove duplicate skills.
- In Janus: add `apiVersion` and widget-relative local assets before the catalogue launches.

**Phase 1 — community submissions and the catalog tab**

- Add the PR template, review checklist and CI.
- Accept widgets with the "community" label; no verified badge.
- Add tag/author/capability filters and search.
- Add the picker Catalog tab, catalogue cache, confirmation dialog and installer for reviewed widgets.

**Phase 2 — trust and convenience**

- Add a maintainer-set "reviewed" badge and a review log.
- Add changelog/version history and hashes in the UI.
- Optionally add a small install CLI that verifies hashes and prints the source.
- Consider a custom domain and per-PR site deployments on a static host.

**Do not build in v1:** accounts, an upload backend, a database, automatic widget execution, analytics, ratings, or automatic installation.

## Decisions taken on 2026-11-30

1. Repository name: `janus-catalog`.
2. Flat, globally unique widget ids that follow the Janus rule; official names are reserved and CI rejects duplicates.
3. Move the skills into the catalogue and remove the plugin-repository copies; the plugin README links to the catalogue.
4. A "verified" badge means a maintainer reviewed that exact version for policy and quality; it is not a safety guarantee and is not self-declared by the contributor.
5. Latest-only widget files, with a changelog and hashes. Older versions live in Git history.
6. Add a stable Janus `apiVersion` and use it for catalogue compatibility ranges.
7. No live preview for now. The catalogue shows a screenshot and source; the plugin picker gets a Catalog tab for browsing and installing reviewed widgets.

The rest of this document is updated for those decisions.

## In-plugin catalogue tab (planned)

The local picker stays the default. A second tab browses the catalogue and installs a reviewed widget into the current vault.

### Browsing

- Tabs: **Local** (vault widgets, default) and **Catalog** (reviewed catalogue widgets).
- The Catalog tab is opt-in in settings; enabling it is the first time the plugin contacts the network. No catalog request happens until the tab is opened.
- Fetch `catalog.json` over HTTPS through Obsidian's request API, with a timeout and a size cap. Cache it in memory (and optionally on disk) with an ETag or TTL so opening many empty blocks does not hammer the host.
- Cards show title, description, author, license, version, category, reviewed/official badge, declared capabilities, installed state and size. Use plain text, not HTML from the catalogue.
- Group by category with a search box and tag filters. Show counts per category.
- If the catalogue is unreachable, keep the Local tab and show a retry message. Do not block the note.
- Installed widgets show as Installed with their local version; do not offer a second copy under the same id.

### Install flow

The Add button is a remote code installer, so it must be deliberate:

1. Clicking **Add** opens a confirmation dialog, not a silent install. It shows title, author, license, version, source link, declared capabilities (network endpoints, vault write, filesystem), file sizes, and the warning that widgets run with full privileges.
2. The user confirms. The plugin downloads only the declared text files (`.html`, `.css`, `.js`, local assets) via the request API. No screenshots, binaries or remote scripts.
3. Validate before writing: a Janus-valid id, exact file list, no path traversal, no hidden segments, no remote `src`/`href`, no `type="module"` scripts, size limits, and SHA-256 hashes from `catalog.json`.
4. Write into the configured widgets root (`Janus/widgets/<id>/` by default). Refuse to overwrite an existing folder in v1. Validate everything in memory first; on a write failure, remove what was created.
5. After success, show a Notice and insert the widget id into the current `ui` block. The user can then edit its config.
6. Do not auto-update, auto-install or install from a link without confirmation. A later update flow must detect local changes and back up or refuse.

### Trust and security

- All catalogue entries are merged only after review; `catalog.json` contains only reviewed versions.
- Hashes protect against partial/tampered transport, but a compromised catalogue could publish matching hashes. Pin the catalogue host/URL. For a public launch, sign the catalogue (a maintainer key whose public key ships in the plugin) or pin the catalogue to an immutable release; decide before the Add button is enabled for community widgets.
- The plugin is not a sandbox. The confirmation dialog and the security page must say so.
- The catalogue URL is fixed in the plugin. If a custom catalog URL setting is added, mark it advanced and warn that the operator becomes the trust root.
- Network access is user-visible and opt-in; do not send telemetry, vault paths or note contents. Only fetch the catalogue and the selected widget files.
- Validate catalogue JSON with a schema; ignore unknown fields; cap entries, files and bytes. Treat titles, descriptions and links as untrusted text.

### Not in v1

- No live preview. The catalogue shows a screenshot and source; the picker shows metadata only.
- No automatic updates, ratings, analytics or accounts.
- No uninstall UI. Removing a folder from the vault remains the user's action.
## Changes needed in Janus

### 1. Publish a stable API version (must, before catalogue launch)

Today `manifest.json` has the plugin version (`0.6.0`) and no API version. The catalogue needs a contract independent of plugin releases. Add a `JANUS_API_VERSION` constant and publish it in a machine-readable file, for example `api.json`:

```json
{ "apiVersion": 1, "janusVersion": "0.6.0" }
```

- Bump `apiVersion` only for a breaking change to the widget contract (the `ui` namespaces, block syntax, asset rules, mount behavior).
- Keep it in the repository root and in release assets so the catalogue can read it.
- The catalogue uses `widget.json` `janusApi` (for example `"1"`) instead of guessing from the plugin version.
- Freeze API v1 and, ideally, cut a 1.0 release before inviting community widgets. SemVer treats `0.y.z` as unstable, and a catalogue needs a compatibility promise users can rely on.

### 2. Support widget-relative local assets (must)

Janus currently resolves `script src` and stylesheet links as vault-relative paths. `safePath` rejects `.` and `..` segments (`src/core.ts`), so a widget cannot say `./assets/weather-icons.js`. The weather widget uses an absolute `Janus/lib/weather-icons.js`, which breaks in a `_UI` vault or under a custom root.

For a self-contained catalogue widget, the folder must be portable. Add support for `./` paths relative to the widget folder:

- `./assets/foo.js` resolves to `<widgets root>/<id>/assets/foo.js`.
- `../` stays rejected; assets must live inside the widget folder.
- Vault-relative paths remain supported for existing widgets.
- Inline blocks can either resolve `./` against the note folder or keep rejecting it; document the choice.
- Update `src/assets.ts`, `src/inline.ts`, `src/renderer.ts`, tests, the demo weather widget and the skill.

This is the difference between "copy this folder" and "also install this shared library in the right vault root". The catalogue should require self-contained widget folders and reject references outside them.

### 3. Build the picker catalog tab and installer (must for the tab)

- Add a Catalog tab to the existing picker; keep Local as the default.
- Fetch and cache `catalog.json` through Obsidian's request API; schema-check and size-limit it.
- Add the confirmation dialog, downloader, path and hash validation, atomic write, rollback, installed-state detection and post-install insertion.
- Add the opt-in setting, the fixed catalogue URL and the trust-warning copy.
- Tests use a mocked request API and fixture catalogue; no widget code is executed.
- Decide the trust root before enabling community installs: a signed catalogue with a public key shipped in the plugin, or an immutable release the plugin pins.

### 4. Move the skills and update links (must)

- Move `skill/janus-quickstart` and `skill/janus-widgets` to the catalogue.
- Remove the plugin copies to avoid drift.
- Point the plugin README and docs at the catalogue.
- Keep the skill self-contained; it should not require the catalogue to render a `ui` block.

### 5. Test the official catalogue widgets (must)

- Add a small compatibility check that copies `widgets/official/*` into a test vault or a fixture and runs the catalogue's static checks.
- Keep at least one real Obsidian smoke test per official widget for each Janus release.
- The plugin's tests stay Node-only; installer tests use a mocked request API and a fixture catalog. Community widgets are never executed in CI.

### 6. Later: protocol handler or CLI (not v1)

Copying `widgets/<id>/` into `Janus/widgets/<id>/` and the picker's Add button cover v1. A `janus://install` protocol handler or a separate CLI adds another network and update surface; if added later, verify hashes and show the source before writing.

### 7. Documentation and policy (must)

- Document self-contained assets, the API version, the catalogue tab, the install confirmation and the trust limits.
- State that a catalogue listing is not a security guarantee.
- Keep the plugin's security section accurate: full privileges, not a sandbox.
- Link the catalogue from the plugin README, but keep plugin installation separate.



## Alternatives considered

- **Separate repository per widget.** Endless repositories, no shared review, impossible to browse consistently, and agents cannot fetch one index.
- **Catalogue inside the plugin repository.** Mixes executable community content with plugin releases, makes the plugin review surface larger, and couples widget cadence to plugin cadence.
- **An awesome-list only.** Cheap, but no validation, no metadata, no search, no hashes and poor agent ergonomics.
- **A dynamic web app with accounts and uploads.** Much more attack surface and operations for no benefit at this scale.
- **Publish widgets as npm packages.** They are folder trees for a vault, not JS modules; npm adds a build step and registry semantics that do not match Janus.
- **Put widgets in the Obsidian community plugin directory.** They are not plugins and do not follow the plugin manifest/release model.

## Open decisions

1. Domain: use the GitHub Pages URL initially, or a custom domain such as `catalog.janus.md`.
2. Trust root for installs: signed catalogue with a public key in the plugin, or a pinned immutable release. Decide before enabling community installs.
3. Catalogue tab default: off (opt-in) or on but network idle until opened. Recommendation: off; enable in settings.
4. Install scope: reviewed widgets only (the recommendation), or also unreviewed community submissions. Do not list unreviewed code in `catalog.json`.
5. Updates: none in v1; later, how to detect local edits and whether to back up before replacing.
6. Who reviews, expected response time, and how removal disputes are handled.
7. Whether official widgets keep their current ids (`weather`, `section-header`) or use a reserved prefix.
8. Whether to add a `janus-catalog` skill or a separate CLI later.
9. Whether a custom catalogue URL setting is allowed; if so, how prominently to warn that the operator becomes the trust root.

## Sources

All checked 2026-11-30.

- GitHub Pages limits: <https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits>
- GitHub Pages publishing and Actions workflow: <https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site>
- GitHub Actions security hardening: <https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions>
- Pagefind: <https://pagefind.app/docs/>
- OpenCode skills and HTTP catalogs: <https://opencode.ai/docs/skills/>
- shadcn registry: <https://ui.shadcn.com/docs/registry>, <https://ui.shadcn.com/docs/registry/registry-json>, <https://ui.shadcn.com/docs/registry/registry-item-json>
- Raycast store preparation: <https://developers.raycast.com/basics/prepare-an-extension-for-store>
- Raycast extensions repository: <https://github.com/raycast/extensions>
- Obsidian community directory and submission entry point: <https://github.com/obsidianmd/obsidian-releases>
- Semantic Versioning 2.0.0: <https://semver.org/>
- SPDX License List: <https://spdx.org/licenses/>
- Developer Certificate of Origin 1.1: <https://developercertificate.org/>

Local Janus facts:

- Widget id rule: `src/core.ts` (`ID_RE`).
- Full-privilege model: `README.md` and `skill/janus-widgets/references/security.md`.
- Current skills: `skill/janus-quickstart/SKILL.md` and `skill/janus-widgets/`.
- Current plugin version: `manifest.json` (0.6.0).

## What could become outdated

- GitHub Pages limits, Actions templates and the exemption for custom workflows.
- OpenCode's HTTP catalog format and `skills` configuration.
- The shadcn registry schema (used here as a precedent, not a dependency).
- Raycast and Obsidian review policies and repository layouts.
- Janus's widget id rules and API version.
- SPDX License List version (3.29.0 at the check date).
- SemVer specification (stable, but the source page can change).

Recheck these before launch and before changing the submission contract.
