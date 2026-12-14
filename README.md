# GitFeed

![GitFeed 海报](docs/assets/gitfeed-banner.jpg)

[![CI](https://github.com/bosens-China/GitFeed/actions/workflows/release.yml/badge.svg)](https://github.com/bosens-China/GitFeed/actions/workflows/release.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

GitFeed 是一款跨平台、本地优先的个人 Git 周报桌面工具。它从多个本地 Git 仓库聚合提交记录，按时间线整理并一键复制为 Markdown 周报，同时在主内容右侧提供独立的代码 Diff 检查栏和可选的 AI 报告整理栏。

## 核心功能

- **多项目管理**：集中管理参与周报的本地 Git 仓库，支持仓库状态诊断和多分支只读分析。
- **开发活动聚合**：支持按天、周、月、季、年和自定义日期范围聚合提交，并可通过“上一周期”“下一周期”快速翻页。默认仅统计工作日，也可随时切换查看全部日期。
- **双模式周报整理**：汇总周报支持“按时间”（默认，每日内按项目整理）和“按项目”（每项目内按日期整理）两种排版，也可按项目临时筛选。本地规则周报保留完整提交信息，不依赖 AI 即可离线使用。
- **Markdown 预览与复制**：实时预览单项目或汇总周报，并一键复制到系统剪贴板。
- **右侧独立多栏工作区**：代码 Diff 和 AI 报告整理在主内容右侧相互独立，支持按需展开为 3 栏或 4 栏并排对照（`左侧栏 | 主内容 | Diff | AI`）。两栏各自支持拖拽调宽、加宽和独立关闭，面板状态与 AI 对话历史按左侧项目和汇总页分别保存，切换页面或核对 Diff 时不会丢失进度。代码差异默认采用单栏 Unified Diff，可切换为双栏对照。
- **角色分组筛选**：首次启动自动创建默认分组“我”，并尝试带入系统全局 Git 用户名和邮箱。支持将同一人的多个姓名和邮箱归入同一分组，或按成员建立多个分组，也可从提交历史中一键提取作者。
- **浅色与深色主题**：基于 React、shadcn/ui 和 Tailwind CSS v4 构建，支持浅色、深色和跟随系统三种模式。
- **GitHub 与版本检查**：在设置中访问项目主页，或手动检查最新正式版本。
- **中国法定节假日数据**：内置 2026 年放假与调休安排，在周报日期和日期选择器中标注休息日与调休上班，并分别统计活跃工作日和休息日。应用默认定期检查未来年份数据（支持双源回退，公布后自动下载），也可在设置中关闭自动检查或手动检查。

节假日数据来自 [holiday-cn](https://github.com/NateScarlet/holiday-cn)（[MIT License](resources/licenses/holiday-cn-LICENSE.txt)）。未来年份尚未公布或网络不可用时，已有数据仍可离线使用，未知日期不会被当作休息日过滤；关闭“仅工作日”即可查看全部日期，筛选不会改变提交顺序。

## 可选 AI 报告整理

单项目与汇总报告工具栏会根据当前时间维度显示对应入口（日报、周报、月报、季报、年报或工作汇报）。点击后右侧立即展开 AI 栏，并自动发送简短的润色请求（如“润色下周报”“润色下季报”）开始生成；若随后切换时间范围，可点击顶部提示条一键按新周期重新生成。

- **双渠道接入**：支持 OpenAI 官方 Sign in with ChatGPT（SIWC）订阅额度，也支持配置 OpenAI 兼容、Anthropic 原生和 Google 原生三大协议的多家模型服务（涵盖 OpenAI、Claude、Gemini、DeepSeek、阿里云百炼、智谱 GLM、Kimi、硅基流动、火山引擎方舟、MiniMax、OpenRouter、本地 Ollama、LM Studio 及自定义中转站）。
- **双层实时模型发现**：主进程实时拉取 `models.dev` 开源目录，并结合供应商实时模型接口补全 `tool_call` 和上下文长度等能力标签；目录尚未收录的新模型仍可直接选用或手动输入 ID。
- **双层可编辑提示词**：设置中分为直接编辑的“润色提示词”和默认折叠可改的“系统提示词”。默认润色结果按“大类 + 子类”合并去水，正文不夹杂 Git commit hash；AI 可按需只读查看 Diff 和文件片段，并支持多轮追问与一键复制。

## 隐私与本地优先说明

GitFeed 默认完全在本地读取和处理你的 Git 仓库数据。所有 Git 操作均为只读，不修改仓库 HEAD、索引或工作区。

- 未配置 AI 来源或未主动触发 AI 报告整理时，应用不会上传任何 commit message、文件路径或代码内容。
- 主动选择已登录的 Sign in with ChatGPT 或已配置的模型供应商并触发分析或追问时，应用仅将当前筛选范围内的提交摘要，以及按需读取的只读 Diff 或文件片段发送至对应供应商接口（SIWC 渠道强制 `store: false`）。
- OAuth 凭证与各供应商 API Key 均由主进程通过系统加密能力（Electron `safeStorage`）保存在本机，不向页面回传明文，也不写入日志。你可随时在设置中退出授权或移除供应商。

## 下载使用

前往 [Releases](https://github.com/bosens-China/GitFeed/releases) 下载适用于 macOS、Windows 或 Linux 的程序包。

当前版本为个人开源免费工具，提供以下主流桌面平台的程序包：

- macOS：Apple 芯片（M 系列，arm64）的 DMG 和 ZIP。
- Windows：x64 安装程序和免安装 ZIP，解压后运行 `GitFeed/gitfeed.exe`。
- Linux：x64 AppImage 和 DEB。

GitFeed 仅以当前登录用户的权限运行，不申请提权，也不修改文件权限或绕过系统访问控制。本地仓库能否被读取，取决于操作系统和当前用户自身的权限。Linux 普通用户可直接运行 AppImage；DEB 是否需要管理员权限由系统的软件包安装策略决定。

GitFeed 依赖系统中已安装且可通过 `PATH` 调用的 Git，只负责检测可用状态，不负责安装、升级或配置 Git。

**macOS 首次打开**

macOS 版本未使用 Apple Developer ID 签名，也未经过 Apple 公证。首次打开时系统会弹出安全提示，这不代表安装包已损坏：

1. 解压后直接尝试打开，也可放入当前用户可写的应用目录，无需复制到系统级“应用程序”目录。
2. 如果系统阻止打开，进入“系统设置 → 隐私与安全性”。
3. 在 GitFeed 的安全提示旁点击“仍要打开”，再次确认即可。

如果设备由组织管理，且安全策略禁止放行未签名应用，能否运行由该设备的管理策略决定；GitFeed 不会请求管理员权限来绕过限制。

## 发布流程

项目使用 [Google Release Please](https://github.com/googleapis/release-please-action) 自动管理版本和 Changelog。提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/) 规范；发布 PR 合并到主分支后，GitHub Actions 会自动触发多平台构建并发布 GitHub Release。

## 许可证

本项目基于 [MIT License](LICENSE) 协议开源。
