# GitFeed

[![CI](https://github.com/bosens-China/GitFeed/actions/workflows/release.yml/badge.svg)](https://github.com/bosens-China/GitFeed/actions/workflows/release.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

GitFeed 是一款跨平台、本地优先的个人 Git 周报桌面工具，可聚合多个本地 Git 仓库的提交记录，按时间线整理并一键复制为 Markdown 周报。

## 核心功能

- **多项目管理**：集中管理参与周报的本地 Git 仓库，提供仓库可用性诊断与多分支只读分析。
- **开发活动聚合**：支持按天、周、月、季、年和自定义范围聚合提交，配合“上一周期”“下一周期”快速翻页；默认仅看工作日，可切换查看全部日期，统计随可见提交同步更新。
- **双模式周报整理**：汇总周报支持“按时间”（默认，每日内按项目整理）和“按项目”（每项目内按日期整理）两种排版一键切换，也可按项目临时筛选。周报保留完整提交信息，不依赖 AI，也不引入额外的工作项流程。
- **Markdown 预览与复制**：实时预览单项目或汇总周报，并一键复制到系统剪贴板。
- **提交详情与 Diff 预览**：点击提交记录或“相关修改”中的文件名，可直接查看本地代码差异。
- **角色分组筛选**：默认初始化分组“我”（自动带入系统全局 Git 用户名与邮箱），支持将同一人的多个 Git 姓名与邮箱归入同一分组，或按成员建立多个角色分组并设为默认；未分组时直接按 Git 作者筛选，支持从仓库提交历史一键提取成员。
- **浅色与深色主题**：基于 Ant Design 默认主题，支持浅色、深色和跟随系统三种模式。
- **GitHub 与版本检查**：在设置中访问项目主页，或手动检查最新正式版本。
- **中国法定节假日数据**：内置 2026 年放假与调休安排，在周报日期和日期选择器中标记休息日与调休上班，并分别统计活跃工作日和休息日。默认在启动及运行期间定期检查未来年份（支持双源回退，发布后自动下载），也可在设置中关闭自动检查或手动检查。

节假日数据来自 [holiday-cn](https://github.com/NateScarlet/holiday-cn)（[MIT License](resources/licenses/holiday-cn-LICENSE.txt)）。未来年份尚未公布或网络不可用时，已有数据仍可离线使用，未知日期不会被当作休息日过滤；关闭“仅工作日”即可查看全部日期，且筛选不会改变提交的时间顺序。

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
