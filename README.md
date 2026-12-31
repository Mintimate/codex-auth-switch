<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/app-icon-dark.svg">
  <img src="./docs/images/app-icon.svg" width="144" height="144" alt="Codex Auth Switch 应用图标">
</picture>

</div>

<h1 align="center">Codex Auth Switch</h1>

<p align="center"><strong>简体中文</strong> · <a href="./README.en.md">English</a></p>
<p align="center">纯本地的 Codex ChatGPT 多账号切换器</p>

<p align="center">
  <a href="https://codex-auth-switch.mintimate.cn"><strong>在线预览</strong></a> ·
  <a href="https://github.com/Mintimate/codex-auth-switch/releases/latest"><strong>下载桌面版</strong></a> ·
  <a href="https://github.com/Mintimate/codex-auth-switch/issues">反馈问题</a>
</p>

<p align="center">
  <a href="#功能概览">功能概览</a> ·
  <a href="#界面预览">界面预览</a> ·
  <a href="#下载与安装">下载安装</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#安全边界与限制">安全边界</a> ·
  <a href="#开发">开发</a>
</p>

[在线体验](https://codex-auth-switch.mintimate.cn)：无需安装即可浏览页面、切换配色与试算费用（使用虚构数据，真实登录和切换需下载桌面版）。

<table>
  <tr>
    <th width="50%">账号总览与切换</th>
    <th width="50%">订阅价值模拟</th>
  </tr>
  <tr>
    <td align="center" valign="top">
      <a href="./docs/images/dashboard-light.jpg">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="./docs/images/dashboard-dark.jpg">
          <img src="./docs/images/dashboard-light.jpg" width="100%" alt="账号总览：账号池 KPI、分层账号卡片、7 天趋势与步骤联动切换流程">
        </picture>
      </a>
      <a href="./docs/images/dashboard-light.jpg">亮色原图</a> · <a href="./docs/images/dashboard-dark.jpg">暗色原图</a>
    </td>
    <td align="center" valign="top">
      <a href="./docs/images/value-light.jpg">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="./docs/images/value-dark.jpg">
          <img src="./docs/images/value-light.jpg" width="100%" alt="订阅价值模拟：任务预设、输入与缓存比例、近 7 / 30 天 API 参考费用拆分">
        </picture>
      </a>
      <a href="./docs/images/value-light.jpg">亮色原图</a> · <a href="./docs/images/value-dark.jpg">暗色原图</a>
    </td>
  </tr>
</table>

> 截图与动图均使用内置虚构数据，不包含真实账号或凭据；点击图片可查看 2× Retina 原图。

Codex Auth Switch 用于在一台设备上安全保存与切换多个 Codex ChatGPT 登录，并内置 `config.toml` 配置编辑、本机 Token 用量、本地调用监控、订阅额度追踪、价值模拟与环境体检。纯本地运行，不代理请求、不收集遥测，也不管理 API Key 或订阅账单。

> [!IMPORTANT]
> 本项目与 OpenAI 无隶属、赞助或背书关系。Codex、ChatGPT 和 OpenAI 是其各自权利人的商标。

## 功能概览

| 页面         | 核心能力                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| 账号         | 账号池 KPI 与切号建议；卡片 / 列表视图与排序；本地 Codex / 设备码登录；一次性 Auth 迁移；步骤联动切换原理图                          |
| Codex 配置   | 分组安全编辑 `config.toml` 10 项常用白名单键（模型性能、凭据存储、审批与沙箱、输出与联网搜索），保留注释并支持片段预览复制           |
| Token 用量   | 本机会话今日 / 7 天 / 30 天汇总、14 天趋势、缓存与推理占比，以及按模型提供方和切换历史的归属分析                                     |
| 调用监控     | 按自定义滚动窗口查看本地命令执行、文件修改、MCP 工具与联网搜索的会话/轮次链路图及可筛选时间线                                        |
| 订阅额度     | 搜索对比各账号余量、恢复时间轴、可用完整重置、每日活跃热力图与 30 天历史变化（默认每 15 分钟后台自动刷新）                           |
| 订阅价值模拟 | 按 7 / 30 天账号用量与 [OpenAI 公开价格](https://developers.openai.com/api/docs/pricing)试算参考费用，支持预设、比例微调与双模型对比 |
| 实验室       | 多套亮/暗外观主题、旧版项目一次性合并、Windows 商店版启动修复与脱敏诊断日志                                                           |
| 设置         | 语言、私密模式、默认启动页、切换重启策略、代理配置、后台刷新与用量缓存清理、只读环境体检及 GitHub / CNB 签名更新                     |

## 界面预览

点击展开各模块 2× Retina 截图（可点击查看原图）：

<details>
<summary><strong>用量与额度</strong> · 本机 Token 趋势、订阅额度对比与每日活跃热力图</summary>

<table>
  <tr>
    <th width="50%">Token 用量</th>
    <th width="50%">订阅额度</th>
  </tr>
  <tr>
    <td valign="top"><a href="./docs/images/usage-light.jpg"><img src="./docs/images/usage-light.jpg" width="100%" alt="Token 用量：本机会话汇总、14 天趋势与归属分析"></a></td>
    <td valign="top"><a href="./docs/images/quota-light.jpg"><img src="./docs/images/quota-light.jpg" width="100%" alt="订阅额度：每日活跃热力图、账号状态对比与恢复时间轴"></a></td>
  </tr>
</table>

</details>

<details>
<summary><strong>调用监控</strong> · 会话与轮次链路图、工具概览及时间线（亮 / 暗自动切换）</summary>

<p align="center">
  <a href="./docs/images/monitor-light.jpg">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/images/monitor-dark.jpg">
      <img src="./docs/images/monitor-light.jpg" width="100%" alt="调用监控：时间窗口筛选、指标卡片、会话与轮次链路图及调用时间线">
    </picture>
  </a><br>
  <a href="./docs/images/monitor-light.jpg">亮色原图</a> · <a href="./docs/images/monitor-dark.jpg">暗色原图</a>
</p>

</details>

<details>
<summary><strong>Codex 配置与设置</strong> · <code>config.toml</code> 白名单编辑与应用偏好</summary>

<table>
  <tr>
    <th width="50%">Codex 配置</th>
    <th width="50%">设置</th>
  </tr>
  <tr>
    <td valign="top"><a href="./docs/images/config-light.jpg"><img src="./docs/images/config-light.jpg" width="100%" alt="Codex 配置：模型与性能、账号与安全权限、输出与工具分组设置"></a></td>
    <td valign="top"><a href="./docs/images/settings-light.jpg"><img src="./docs/images/settings-light.jpg" width="100%" alt="设置：语言、私密模式、默认页面、切换方式、网络代理与本地目录"></a></td>
  </tr>
</table>

</details>

<details>
<summary><strong>环境体检、更新与 Auth 迁移</strong> · 8 项只读体检、双更新源与一次性迁移动图</summary>

<table>
  <tr>
    <th width="50%">本地环境体检与软件更新</th>
    <th width="50%">一次性 Auth 迁移</th>
  </tr>
  <tr>
    <td valign="top"><a href="./docs/images/diagnostics-light.jpg"><img src="./docs/images/diagnostics-light.jpg" width="100%" alt="本地环境体检 8 项只读检查与 GitHub / CNB 更新源"></a></td>
    <td valign="top"><a href="./docs/images/auth-share-dialog.gif"><img src="./docs/images/auth-share-dialog.gif" width="100%" alt="一次性 Auth 迁移动图：二维码与剪贴板迁移流程"></a></td>
  </tr>
</table>

</details>

## 下载与安装

前往 [Releases](https://github.com/Mintimate/codex-auth-switch/releases/latest) 下载对应安装包：

| 系统    | 架构                  | 格式                          |
| ------- | --------------------- | ----------------------------- |
| macOS   | Apple Silicon / Intel | `.dmg`                        |
| Windows | x64                   | `.exe` / `.msi`               |
| Linux   | x64                   | `.AppImage` / `.deb` / `.rpm` |

- **macOS**：使用 ad-hoc 签名，首次打开可能需在「系统设置 → 隐私与安全性」放行；请仅从本项目 Releases 下载。
- **Linux**：基于 Ubuntu 22.04 构建（需 glibc 2.35+）；AppImage 需先赋权 `chmod +x ./Codex-Auth-Switch_*.AppImage`。

## 快速开始

1. **启用文件凭据存储**：在「Codex 配置」将「登录凭据存储」设为「文件」（写入 `CODEX_HOME/config.toml` 的 `cli_auth_credentials_store = "file"`）。应用不会擅自改动存储模式；`auto` / `keyring` 模式下无法保存当前账号、切换或查额度。
2. 点击「保存当前」收录现有登录，或点击「登录新账号」。每次新增账号时，应用都会在隔离目录中检测本机 Codex。
   - **本地 Codex 登录**在检测通过后默认选中。浏览器授权后先保存账号，由你决定何时切换。若当前账号已重新授权，需先切换到新登录，才能再次保存当前账号。
   - **OAuth 设备码登录**在检测到本机 Codex 无法启动或版本不支持时默认选中。点击按钮申请验证码，授权后会自动保存并切换账号，重启 Codex 后生效。本应用计划在后续版本移除设备码登录。
3. **切换账号**：点击「切换」可选择**仅切换**或**切换并重启**（默认每次询问）。切换时会先回写旧账号最新令牌并原子替换 `auth.json`；自动重启仅作用于 macOS / Windows 桌面端（详情见 [Windows 重启兼容性验证](docs/windows-restart-validation.md)），Linux 或自定义 `CODEX_HOME` 请选「仅切换」后手动重启。
4. **跨设备迁移（可选）**：支持二维码与剪贴板一次性迁移 Auth；发送前请停止发送端 Codex，接收端导入后重启 Codex 生效。

## 安全边界与限制

```text
CODEX_HOME/auth.json  ⟷  Codex Auth Switch (Tauri + Rust)  ⟷  accounts.v1.json
```

- **纯本地与凭据隔离**：无后端、无遥测；认证读写与迁移均在 Rust 端完成，原始令牌不进入前端、报错或日志；macOS / Linux 应用目录权限 `0700`、账号库与临时凭据 `0600`。
- **最小读取与解耦**：Token 用量与调用监控仅提取本机会话元数据，不保留提示词、命令参数或回复正文；API Key 与 ChatGPT 订阅认证严格分离。
- **兼容层声明**：Device OAuth、额度 HTTP 降级、桌面自动重启、本地日志监控、旧版项目合并与 Windows 启动修复均属于隔离兼容层，非官方保证接口。
- **本地 Codex 登录**可在 `auto` 或 `keyring` 模式下保存新登录。保存当前账号、切换、额度查询与价值模拟需要 `file` 模式。本机 Token 用量统计不受此限制。Device Code 仍为 Beta。
- **订阅价值模拟**基于可调假设与公开标准单价进行估算，结果仅供参考，实际费用以账单为准。官方 App Server 不返回订阅到期日。

> [!WARNING]
> OAuth 配对码和一次性 Auth 迁移内容均可能授予账号访问权限，请仅分享给账号本人；迁移完成后不要在发送端继续使用同一账号。

## 开发

需要 Node.js 20+、Rust stable 与 Tauri 2 平台构建依赖：

```bash
npm install
npm run dev       # 启动 Tauri 桌面开发环境
npm run dev:web   # 浏览器预览 UI（内置虚构数据）
npm run dev:demo  # 开发公开只读演示站（构建输出至 dist-demo）
```

提交前检查：

```bash
npm run format && npm run typecheck && npm run build:web
cd src-tauri && cargo fmt --all && cargo test
```

- 界面修改请遵循 [字体规范](docs/typography.md)，并确认中英文、亮/暗主题与窄窗口表现。
- 发布版本请使用 `npm run release <version>` 同步版本号并打标签，推送 `v*` 后由 CI 自动构建、签名并镜像至 CNB。
- 在线演示站由 [部署在线预览](.github/workflows/deploy-preview.yml) 自动验证并部署至 EdgeOne Pages。

## License

[MIT](LICENSE)
