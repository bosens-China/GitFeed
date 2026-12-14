# GitFeed

[![CI](https://github.com/bosens-China/GitFeed/actions/workflows/release.yml/badge.svg)](https://github.com/bosens-China/GitFeed/actions/workflows/release.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

GitFeed 是一款跨平台、本地优先的个人 Git 周报桌面工具，可聚合多个本地 Git 仓库的提交记录，按时间线整理并一键复制为 Markdown 周报，同时在主内容右侧提供独立的代码 Diff 检查栏与可选的周期感知 AI 整理栏（支持 3 栏或 4 栏并排对照）。

## 核心功能

- **多项目管理**：集中管理参与周报的本地 Git 仓库，提供仓库可用性诊断与多分支只读分析。
- **开发活动聚合**：支持按天、周、月、季、年和自定义范围聚合提交，配合“上一周期”“下一周期”快速翻页；默认仅看工作日，可切换查看全部日期，统计随可见提交同步更新。
- **双模式周报整理**：汇总周报支持“按时间”（默认，每日内按项目整理）和“按项目”（每项目内按日期整理）两种排版一键切换，也可按项目临时筛选。本地规则周报保留完整提交信息，无需 AI 即可离线使用，也不引入额外的工作项流程。
- **Markdown 预览与复制**：实时预览单项目或汇总周报，并一键复制到系统剪贴板。
- **右侧独立多栏工作区（代码 Diff + AI 整理，支持 3/4 栏并排）**：点击提交/文件或工具栏的周期感知「AI 生成*」按钮，可在主内容右侧独立展开「代码 Diff」栏或「AI 整理」栏，也支持两栏同时并排显示（`左侧栏 | 主内容 | Diff | AI`），各自可拖拽调宽、加宽与独立关闭；面板开关与 AI 对话历史按左侧路由（各工程与汇总周报）独立绑定，切换项目或核查 Diff 时均不会丢失进行中的 AI 对话与流式状态；代码差异默认单栏 Unified Diff 并支持切换双栏对照。
- **可选周期感知 AI 报告整理（SIWC + 多供应商 API Key）**：单项目与汇总报告工具栏按钮自动适配当前时间维度（`AI 生成日报 / 周报 / 月报 / 季报 / 年报 / 汇报`），点击后立即打开右侧 AI 栏并在对话为空时自动开始生成；若随后切换时间范围，可点击提示条一键「按新周期生成」。支持 OpenAI 官方 Sign in with ChatGPT (SIWC) 订阅额度，也支持配置 **OpenAI 兼容**、**Anthropic 原生** 与 **Google 原生** 三大协议的多家模型服务（OpenAI、Claude、Gemini、DeepSeek、阿里云百炼、智谱 GLM、Kimi、硅基流动、火山引擎方舟、MiniMax、OpenRouter、本地 Ollama / LM Studio 及自定义中转站）。内置双层实时模型发现（主进程拉取 `models.dev` 目录并结合供应商实时模型接口补全 `tool_call` 等能力标签，支持手动输入新模型 ID），默认按可编辑的“精简去水” Skill 输出干净的「大类 + 子类」报告摘要（默认不夹杂 Git commit hash 噪音），按需只读查看代码 Diff，通过流式对话完成多轮追问与一键复制。
- **角色分组筛选**：默认初始化分组“我”（自动带入系统全局 Git 用户名与邮箱），支持将同一人的多个 Git 姓名与邮箱归入同一分组，或按成员建立多个角色分组并设为默认；未分组时直接按 Git 作者筛选，支持从仓库提交历史一键提取成员。
- **浅色与深色主题**：基于 React + shadcn/ui + Tailwind CSS v4 的语义化桌面设计体系，支持浅色、深色和跟随系统三种模式。
- **GitHub 与版本检查**：在设置中访问项目主页，或手动检查最新正式版本。
- **中国法定节假日数据**：内置 2026 年放假与调休安排，在周报日期和日期选择器中标记休息日与调休上班，并分别统计活跃工作日和休息日。默认在启动及运行期间定期检查未来年份（支持双源回退，发布后自动下载），也可在设置中关闭自动检查或手动检查。

节假日数据来自 [holiday-cn](https://github.com/NateScarlet/holiday-cn)（[MIT License](resources/licenses/holiday-cn-LICENSE.txt)）。未来年份尚未公布或网络不可用时，已有数据仍可离线使用，未知日期不会被当作休息日过滤；关闭“仅工作日”即可查看全部日期，且筛选不会改变提交的时间顺序。

## 隐私与本地优先说明

GitFeed 默认完全在本地读取和处理你的 Git 仓库数据，所有 Git 操作均为只读，不修改仓库 HEAD、索引或工作区。

- 未配置 AI 来源或未主动触发「AI 润色分析」时，应用不会上传任何 commit message、文件路径或代码内容。
- 当你主动选择已登录的 Sign in with ChatGPT 或已配置的 API Key / 本地模型供应商并点击分析或继续对话时，应用仅会将当前筛选范围内的提交摘要，以及代理按需读取的对应只读 Diff / 文件片段发送至你所选的供应商接口（SIWC 渠道强制 `store: false`）。OAuth 凭证与各供应商 API Key 均由主进程通过系统加密存储（Electron `safeStorage`）保存在本机，不向渲染进程回传明文，也不写入日志；你可随时在设置中退出授权或移除供应商。

## 下载使用

前往 [Releases](https://github.com/bosens-China/GitFeed/releases) 下载适用于 macOS、Windows 或 Linux 的程序包。

当前版本为个人开源免费工具，仅提供主流桌面平台的程序包：

- macOS 提供 Apple 芯片（M 系列，arm64）的 DMG 与 ZIP。
- Windows 提供 x64 安装程序和免安装 ZIP。免安装版完整解压后运行 `GitFeed/gitfeed.exe`。
- Linux 提供 x64 AppImage 和 DEB。

GitFeed 使用当前登录用户的权限运行，不需要超级管理员或管理员权限，也不会申请提权、修改文件权限或绕过系统访问控制。某个本地仓库能否被选择和读取，由操作系统及当前用户本身的权限决定。Linux 普通用户可以直接运行 AppImage；DEB 是否需要管理员权限仅取决于系统的软件包安装策略。

GitFeed 依赖系统中已有且可通过 `PATH` 调用的 Git，只负责检测 Git 是否可用并显示状态，不负责安装、升级或配置 Git。

### macOS 首次打开

macOS 版本未使用 Apple Developer ID 签名，也未经过 Apple 公证。系统在首次打开时会显示安全提示，这不代表安装包已损坏。

1. 解压后直接尝试打开；也可以放入当前用户可写的应用目录，不要求复制到系统级“应用程序”目录。
2. 如果系统阻止打开，进入“系统设置 → 隐私与安全性”。
3. 在 GitFeed 的安全提示旁点击“仍要打开”，然后再次确认。

如果设备由组织管理，且安全策略禁止当前用户放行未签名应用，能否运行由该设备的管理策略决定；GitFeed 不会请求管理员权限来绕过该策略。

## 本地开发

运行环境要求：Git、Node.js 22+ 和 pnpm 10+。

```bash
# 安装依赖
pnpm install

# 启动开发环境
pnpm dev
```

运行测试与代码检查：

```bash
# 运行单元测试
pnpm test

# 运行 TypeScript 类型检查
pnpm typecheck

# 运行代码规范检查
pnpm lint
```

本地打包对应平台的桌面应用：

```bash
pnpm build:mac
pnpm build:win
pnpm build:linux
```

## 发布流程

项目使用 [Google Release Please](https://github.com/googleapis/release-please-action) 自动化管理版本与 Changelog。提交信息遵循 [Conventional Commits](https://www.conventionalcommits.org/) 规范；当发布 PR 合并到主分支后，GitHub Actions 将自动触发多平台二进制构建并发布 GitHub Release。

## 许可证

本项目基于 [MIT License](LICENSE) 协议开源。
