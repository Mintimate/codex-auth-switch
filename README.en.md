<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/app-icon-dark.svg">
  <img src="./docs/images/app-icon.svg" width="144" height="144" alt="Codex Auth Switch app icon">
</picture>

</div>

<h1 align="center">Codex Auth Switch</h1>

<p align="center"><a href="./README.md">简体中文</a> · <strong>English</strong></p>
<p align="center">A local-only account switcher for Codex ChatGPT</p>

<p align="center">
  <a href="https://codex-auth-switch.mintimate.cn"><strong>Live demo</strong></a> ·
  <a href="https://github.com/Mintimate/codex-auth-switch/releases/latest"><strong>Download desktop app</strong></a> ·
  <a href="https://github.com/Mintimate/codex-auth-switch/issues">Report an issue</a>
</p>

<p align="center">
  <a href="#overview">Overview</a> ·
  <a href="#interface-preview">Preview</a> ·
  <a href="#download-and-install">Download</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#security-and-limitations">Security</a> ·
  <a href="#development">Development</a>
</p>

[Try the live demo](https://codex-auth-switch.mintimate.cn): explore every page, switch themes, and simulate API costs without installing (uses fictional data; real sign-in and switching require the desktop app).

<table>
  <tr>
    <th width="50%">Accounts overview and switching</th>
    <th width="50%">Subscription value simulator</th>
  </tr>
  <tr>
    <td align="center" valign="top">
      <a href="./docs/images/dashboard-light.jpg">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="./docs/images/dashboard-dark.jpg">
          <img src="./docs/images/dashboard-light.jpg" width="100%" alt="Accounts overview: account pool KPIs, layered account cards, 7-day sparklines, and step-synced switching flow">
        </picture>
      </a>
      <a href="./docs/images/dashboard-light.jpg">Light original</a> · <a href="./docs/images/dashboard-dark.jpg">Dark original</a>
    </td>
    <td align="center" valign="top">
      <a href="./docs/images/value-light.jpg">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="./docs/images/value-dark.jpg">
          <img src="./docs/images/value-light.jpg" width="100%" alt="Subscription value simulator: task presets, input/cache ratios, and 7 / 30-day API reference cost breakdown">
        </picture>
      </a>
      <a href="./docs/images/value-light.jpg">Light original</a> · <a href="./docs/images/value-dark.jpg">Dark original</a>
    </td>
  </tr>
</table>

> Chinese UI screenshots and animations use built-in fictional data with no real accounts or credentials. Click any image for the 2× Retina original.

Codex Auth Switch saves and switches multiple Codex ChatGPT logins on one device, with built-in `config.toml` editing, local Token usage analytics, local call monitoring, subscription quota tracking, value simulation, and environment diagnostics. Purely local: no request proxying, no telemetry, and no API key or billing management.

> [!IMPORTANT]
> This project is not affiliated with, sponsored by, or endorsed by OpenAI. Codex, ChatGPT, and OpenAI are trademarks of their respective owners.

## Overview

| Page                         | Key capabilities                                                                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts                     | Account pool KPIs and switch suggestions; card/list view & sorting; local Codex / Device Code login; one-time Auth transfer; step-synced switching flow                                     |
| Codex config                 | Safely edit 10 allowlisted `config.toml` keys across model performance, credentials, approvals/sandbox, and output/web search, with live snippet preview & copy                             |
| Token usage                  | Local session totals (today / 7d / 30d), 14-day trends, cache/reasoning shares, and attribution by model provider and switch timeline                                                       |
| Call monitor                 | Inspect local command executions, file edits, MCP tools, and web searches in a rolling window via session/turn flow graphs and filterable timelines                                         |
| Subscription quotas          | Search and compare quotas, recovery timelines, full resets, daily activity heatmaps, and 30-day quota history (auto-refreshes every 15 min in background)                                   |
| Subscription value simulator | Estimate reference API costs for 7 / 30 days of usage using [OpenAI public pricing](https://developers.openai.com/api/docs/pricing), with presets, share sliders, and dual-model comparison |
| Labs                         | Light/dark theme palettes, one-time legacy project merge, Windows Store startup repair, and redacted diagnostic logs                                                                        |
| Settings                     | Language, private mode, startup page, switching/restart mode, proxy, background refresh & cache cleanup, read-only diagnostics, and GitHub / CNB signed updates                             |

## Interface Preview

Expand any group below for 2× Retina screenshots (click an image to open the original):

<details>
<summary><strong>Usage and quotas</strong> · Local Token trends, account quota comparisons, and daily heatmap</summary>

<table>
  <tr>
    <th width="50%">Token usage</th>
    <th width="50%">Subscription quotas</th>
  </tr>
  <tr>
    <td valign="top"><a href="./docs/images/usage-light.jpg"><img src="./docs/images/usage-light.jpg" width="100%" alt="Token usage: local session totals, 14-day trend, and attribution"></a></td>
    <td valign="top"><a href="./docs/images/quota-light.jpg"><img src="./docs/images/quota-light.jpg" width="100%" alt="Subscription quotas: daily activity heatmap, account comparison, and recovery timeline"></a></td>
  </tr>
</table>

</details>

<details>
<summary><strong>Call monitor</strong> · Session and turn flow graph, tool overview, and timeline (light / dark)</summary>

<p align="center">
  <a href="./docs/images/monitor-light.jpg">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/images/monitor-dark.jpg">
      <img src="./docs/images/monitor-light.jpg" width="100%" alt="Call monitor: time-window filters, KPI cards, session/turn flow graph, and call timeline">
    </picture>
  </a><br>
  <a href="./docs/images/monitor-light.jpg">Light original</a> · <a href="./docs/images/monitor-dark.jpg">Dark original</a>
</p>

</details>

<details>
<summary><strong>Codex configuration and settings</strong> · Allowlisted <code>config.toml</code> controls and app preferences</summary>

<table>
  <tr>
    <th width="50%">Codex configuration</th>
    <th width="50%">Settings</th>
  </tr>
  <tr>
    <td valign="top"><a href="./docs/images/config-light.jpg"><img src="./docs/images/config-light.jpg" width="100%" alt="Codex configuration: grouped settings for model performance, security permissions, and output tools"></a></td>
    <td valign="top"><a href="./docs/images/settings-light.jpg"><img src="./docs/images/settings-light.jpg" width="100%" alt="Settings: language, private mode, startup page, switching mode, proxy, and local paths"></a></td>
  </tr>
</table>

</details>

<details>
<summary><strong>Diagnostics, updates, and Auth transfer</strong> · 8 read-only checks, update sources, and transfer animation</summary>

<table>
  <tr>
    <th width="50%">Environment diagnostics and updates</th>
    <th width="50%">One-time Auth transfer</th>
  </tr>
  <tr>
    <td valign="top"><a href="./docs/images/diagnostics-light.jpg"><img src="./docs/images/diagnostics-light.jpg" width="100%" alt="Read-only environment diagnostics with 8 checks and GitHub / CNB update sources"></a></td>
    <td valign="top"><a href="./docs/images/auth-share-dialog.gif"><img src="./docs/images/auth-share-dialog.gif" width="100%" alt="One-time Auth transfer animation: QR code and clipboard flow"></a></td>
  </tr>
</table>

</details>

## Download and Install

Download the installer for your platform from [Releases](https://github.com/Mintimate/codex-auth-switch/releases/latest):

| System  | Architecture          | Format                        |
| ------- | --------------------- | ----------------------------- |
| macOS   | Apple Silicon / Intel | `.dmg`                        |
| Windows | x64                   | `.exe` / `.msi`               |
| Linux   | x64                   | `.AppImage` / `.deb` / `.rpm` |

- **macOS**: Uses an ad-hoc signature; first launch may require approval in **System Settings → Privacy & Security**. Download only from this project's Releases page.
- **Linux**: Built on Ubuntu 22.04 (requires glibc 2.35+); make AppImages executable first with `chmod +x ./Codex-Auth-Switch_*.AppImage`.

## Quick Start

1. **Enable file-based credential storage**: Open **Codex config** and set **Credential storage** to **File** (writes `cli_auth_credentials_store = "file"` to `CODEX_HOME/config.toml`). Existing storage modes are never altered automatically; saving the current account, switching, and quota checks require file mode.
2. Select **Save current** or **Log in to another account**. Each time you open the sign-in dialog, the app checks your local Codex installation in an isolated directory.
   - **Local Codex sign-in** is preselected when the check succeeds. Browser authorization saves the account so you can switch later. If you reauthorize the active account, switch to the new sign-in before saving the current login again.
   - **OAuth device code sign-in** is preselected if Codex cannot start or reports an incompatible version. Request a code to continue. Authorization saves and switches accounts automatically. Restart Codex to apply the change. This app will remove device code sign-in in a future release.
3. **Switch accounts**: Click **Switch** and choose **Switch only** or **Switch and restart** (asks every time by default). Switching writes back the previous account's latest tokens and atomically replaces `auth.json`; auto-restart supports macOS / Windows desktop clients only (see [Windows restart validation (Chinese)](docs/windows-restart-validation.md)), while Linux or custom `CODEX_HOME` setups should use **Switch only** and restart manually.
4. **Transfer across devices (optional)**: Move credentials once via QR code or clipboard. Stop Codex on the sender first, then restart Codex on the receiver after import completes.

## Security and Limitations

```text
CODEX_HOME/auth.json  ⟷  Codex Auth Switch (Tauri + Rust)  ⟷  accounts.v1.json
```

- **Local-only and credential isolation**: No backend or telemetry; Rust handles all auth reads, transfers, and writes so raw tokens never enter the frontend, errors, or logs. On macOS/Linux, app-data dirs use `0700` and vaults/temp auth files use `0600`.
- **Minimal reads and auth separation**: Token usage and call monitoring read local session metadata only — never prompts, command arguments, or replies. API Key auth stays strictly separate from ChatGPT subscriptions.
- **Compatibility layers**: Device OAuth, direct HTTP quota fallback, desktop auto-restart, local log monitoring, legacy project merge, and Windows startup repair are isolated compatibility implementations, not officially guaranteed APIs.
- **Local Codex sign-in** can save a new login in `auto` or `keyring` mode. Saving the current account, switching, quota queries and value simulation require `file` mode. Local token usage works in all modes. Device Code remains in beta.
- **Value simulation** estimates costs using editable assumptions and published rates. Refer to your bill for actual charges. The App Server does not expose subscription expiry.

> [!WARNING]
> OAuth pairing codes and one-time Auth transfers grant account access. Share them only with the account owner, and stop using the account on the sending device after transferring.

## Development

Requires Node.js 20+, Rust stable, and Tauri 2 platform dependencies:

```bash
npm install
npm run dev       # Start Tauri desktop dev app
npm run dev:web   # Browser UI preview (built-in fictional data)
npm run dev:demo  # Develop the read-only public demo (builds to dist-demo)
```

Pre-commit checks:

```bash
npm run format && npm run typecheck && npm run build:web
cd src-tauri && cargo fmt --all && cargo test
```

- Follow the [typography guide](docs/typography.md) for UI changes and verify both languages, light/dark themes, and narrow windows.
- Release with `npm run release <version>` to bump files, commit, and tag; pushing `v*` triggers CI builds, signing, and CNB mirroring.
- The live demo is validated and deployed to EdgeOne Pages via [Deploy live demo](.github/workflows/deploy-preview.yml).

## License

[MIT](LICENSE)
