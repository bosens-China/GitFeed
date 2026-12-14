# Changelog

## [1.4.1](https://github.com/bosens-China/GitFeed/compare/v1.4.0...v1.4.1) (2026-12-14)


### Bug Fixes

* **ci:** 按发布标签检出打包并校验三平台产物版本 ([bb54e56](https://github.com/bosens-China/GitFeed/commit/bb54e568453fbc2553764636129219f23b666202))

## [1.4.0](https://github.com/bosens-China/GitFeed/compare/v1.3.1...v1.4.0) (2026-12-11)


### Features

* **holidays:** 运行期间定期检查节假日并支持备用数据源 ([9ed7abb](https://github.com/bosens-China/GitFeed/commit/9ed7abb97b2e9f23a9b38be1754b90dd023f86ec))
* **report:** 新增角色分组、周期翻页与周报排版切换 ([6ac5938](https://github.com/bosens-China/GitFeed/commit/6ac5938fff91eec798a13ce158a622c06fc52e88))

## [1.3.1](https://github.com/bosens-China/GitFeed/compare/v1.3.0...v1.3.1) (2026-10-10)


### Bug Fixes

* **filters:** 统一时间筛选控件并修正对齐 ([b8cf6fc](https://github.com/bosens-China/GitFeed/commit/b8cf6fc7865cad9f184126af296231f3080790ff))
* **time:** 按完整自然周和自然月解析预设范围 ([e488ccd](https://github.com/bosens-China/GitFeed/commit/e488ccdf87ca43706775e3a3530795d911551ea8))

## [1.3.0](https://github.com/bosens-China/GitFeed/compare/v1.2.0...v1.3.0) (2026-10-08)


### Features

* **diff:** 点击文件直达对应变更 ([db5f705](https://github.com/bosens-China/GitFeed/commit/db5f70535b870cab3fffa0a5571d16dd1eadf59b))
* **holidays:** 内置年度数据并支持自动更新 ([500c5f6](https://github.com/bosens-China/GitFeed/commit/500c5f623336e05d513bba85cde1058efb335669))
* **report:** 按时间线展示并筛选工作日 ([63e7cc2](https://github.com/bosens-China/GitFeed/commit/63e7cc2eb1f7f3ba587b3092dc95399d43ff7bc0))


### Bug Fixes

* **git:** 按作者时间流式筛选提交 ([0533edd](https://github.com/bosens-China/GitFeed/commit/0533edd7b637f18e38402a724116b7ea803f2eb8))
* **store:** 保留损坏配置并暴露读取错误 ([a73dcc7](https://github.com/bosens-China/GitFeed/commit/a73dcc792d928f5485d0e0c1b6d80707f75b6bc6))
* **ui:** 使用系统标题栏并显示配置错误 ([dc6e716](https://github.com/bosens-China/GitFeed/commit/dc6e716f2d7ef471e87a30d5a95d6bc193aba32b))

## [1.2.0](https://github.com/bosens-China/GitFeed/compare/v1.1.0...v1.2.0) (2026-09-07)


### Features

* **commits:** 支持按需读取本地提交详情与代码 Diff 对照 ([f6af53f](https://github.com/bosens-China/GitFeed/commit/f6af53fd2756193a2813166dae7a4d9961452d2f))
* **feed:** 强化提交条目悬浮状态并升级时间跟随气泡交互动效 ([1ab3353](https://github.com/bosens-China/GitFeed/commit/1ab3353d59255d3ed5a70892e10003fd7b846c13))
* **ui:** 封装多选即关下拉组件 ClosingMultiSelect ([b825685](https://github.com/bosens-China/GitFeed/commit/b825685186a0bb1f250468f5f86f3ccc98ead140))
* **workbench:** 支持单工程视图状态记忆与分支筛选重构 ([af6e1b4](https://github.com/bosens-China/GitFeed/commit/af6e1b4568968732fd923dfef3ecbc12c8d85bb6))


### Bug Fixes

* **git:** 修复仓库查询边界与周报提交定位 ([600e96f](https://github.com/bosens-China/GitFeed/commit/600e96f7602c98c907afb73dccd8299129eb7b2d))
* **lint:** 修复 TypeScript lint 报错 ([cf6ffce](https://github.com/bosens-China/GitFeed/commit/cf6ffce295b17fae2ab15770ec84734d46100eb6))

## [1.1.0](https://github.com/bosens-China/GitFeed/compare/v1.0.0...v1.1.0) (2026-09-04)


### Features

* 更新应用图标 ([1f8e103](https://github.com/bosens-China/GitFeed/commit/1f8e103464b23a4dcf646e9756df8c0e95abdcc0))

## 1.0.0 (2026-09-04)


### Features

* 初始化 GitFeed 桌面工作台 ([302093d](https://github.com/bosens-China/GitFeed/commit/302093d6aef94feaafe9224fc4edbd071a2f5b54))
* 重构桌面端为多工程周报工作台并支持路由与国际化 ([2d31f75](https://github.com/bosens-China/GitFeed/commit/2d31f7581706f4fabf80b1659d4dcc7e76fecfc7))
