# Fuxktable

> 以多维表格为底座的轻量业务协同平台。用一套可私有化部署的系统，把业务台账、表单收集、自动化通知、审批待办、应用首页和权限治理放在一起。

[English](./README.en.md) | 中文

![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6-2d3748?logo=prisma)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white)

## 简介

Fuxktable 是一个面向中小团队和私有化场景的业务数据平台。它不是只做表格 CRUD，而是把多维表格、业务应用入口、公开表单、自动化、通知、审批状态和权限中心组合成一个可落地的协同工具。

你可以用它搭建：

- CRM 客户与跟进台账
- OA 审批、用印、请假、采购流程台账
- ERP Lite 采购、库存、供应商管理
- 项目协同、任务跟踪、会议纪要
- 表单收集、公开提交、内部处理
- 面向业务团队的 App 首页和数据入口

## 核心特性

### 多维表格

- Workspace、Base、Table、Field、Record、View 数据模型
- Grid、Kanban、Calendar、Gantt、Dashboard、Form 多视图
- 文本、长文本、数字、单选、多选、日期、复选框、用户、附件等基础字段
- 关联记录、lookup、rollup、formula 等关系和计算字段
- 批量创建、批量更新、批量删除、CSV/Excel 导入、视图导出
- 记录详情、评论、活动流、通知中心

### 业务应用模式

- Business App、App Page、App Block
- 多页面导航、页面模板、页面复制、页面排序
- 支持业务概览、表入口、记录列表、表单入口、审批待办、快捷入口、最近动态、文本区块
- 区块支持新增、编辑、排序、删除和宽度配置
- 模板安装后可自动生成业务应用首页

### 表单、自动化和审批

- Form View 可生成公开分享链接
- 外部用户可提交表单，数据写入对应表
- 自动化支持记录创建/更新触发
- 自动化动作支持添加评论、更新记录、发送通知
- 审批 MVP 基于审批状态字段，支持提交、通过、驳回、重开
- App 首页和 CLI 可查看审批待办

### 权限中心

Fuxktable 内置统一权限中心，用于解决“谁能看什么、为什么能看、能做哪些操作”的问题。

已支持：

- Workspace 角色：所有者、管理员、编辑者、查看者
- App/Table 可见性：工作区可见或仅显式授权
- App/Table 成员角色：管理者、编辑者、查看者
- View 可见性
- Field 查看、编辑、管理角色矩阵
- Record scope：全部记录、创建人、用户字段、条件规则
- 按表角色覆盖记录范围
- 表级风险动作策略：删除、导入、导出、附件下载、视图复制、自动化、分享
- App Dashboard 访问策略
- App 页面复制策略
- 工作区邀请、未注册邮箱邀请、注册后自动入组
- 工作区所有者转移
- 权限预设：工作区只读/协作者/管理员，限定应用或限定表授权
- 保存前影响预览
- 权限审计、筛选、CSV 导出和部分回滚辅助
- 治理看板：成员基线、资源暴露、数据收口、高风险动作、审计留存

权限总览页会按成员解释有效权限，包括可进入资源、不可见资源、字段/视图/记录收口和高风险动作，方便管理员快速判断授权是否合理。

## 技术栈

- Frontend：Next.js App Router、React、Tailwind CSS、lucide-react
- Backend：Next.js Route Handlers、Prisma、Zod
- Database：PostgreSQL
- Auth：Cookie session、JWT、bcrypt
- CLI：Commander、JSON-first API client
- Runtime：Node.js、Docker Compose
- Testing：Vitest、HTTP smoke、CLI smoke

## 快速开始

### 环境要求

- Node.js 20+
- npm 10+
- PostgreSQL 16+
- Docker 可选，但推荐用于本地数据库

### 本地开发

```bash
git clone https://github.com/Vazone/Fuxktable.git
cd Fuxktable

cp .env.example .env
docker compose up postgres -d

npm install
npm run db:generate
npm run db:dev
npm run db:seed
npm run dev
```

访问：

```text
http://localhost:3000
```

### 常用命令

```bash
npm run lint
npm run test
npm run build
npm run deploy:check
npm run smoke:test
npm run cli:smoke
npm run cli -- --help
```

生产式本地启动：

```bash
npm run build
npm run start
```

请使用 `npm run start` 启动生产构建。它会准备 standalone 运行目录和静态资源，避免直接运行 `.next/standalone/server.js` 时出现静态资源路径问题。

## CLI

CLI 面向脚本和 AI 自动化场景设计，默认非交互、JSON 输出。

```bash
npm run cli -- health
npm run cli -- ready
npm run cli -- version-info
npm run cli -- auth login --email owner@example.com --password <password>
```

一条命令创建基础数据空间：

```bash
npm run cli -- ai bootstrap \
  --email ai@example.com \
  --password <password> \
  --workspace "AI Workspace" \
  --base "AI Base" \
  --table "Tasks"
```

常见资源操作：

```bash
npm run cli -- workspace list
npm run cli -- template list
npm run cli -- app create --workspace-id <workspaceId> --base-id <baseId> --name "业务应用"
npm run cli -- table access --id <tableId> --visibility private
npm run cli -- record list --table-id <tableId> --page-size 50
npm run cli -- view export --id <viewId> --out ./exports/tasks.csv
```

复杂 JSON 参数支持 `@file.json`：

```bash
npm run cli -- record create --table-id <tableId> --values @record-values.json
```

## 部署

### Docker Compose

```bash
cp .env.production.example .env.production
# 修改 JWT_SECRET、DATABASE_URL、APP_URL、SESSION_COOKIE_SECURE 等生产配置

docker compose build
docker compose run --rm app npx prisma migrate deploy
docker compose run --rm app npm run deploy:check
docker compose up -d
```

### 生产检查

`npm run deploy:check` 会检查：

- 数据库连接
- 上传目录可写性
- 生产环境关键配置
- JWT_SECRET 是否仍为占位值或过短
- APP_URL、Cookie Secure、CORS 等安全配置

## 项目结构

```text
src/
  app/          Next.js 页面和 API 路由
  components/   前端组件
  lib/          前端通用工具和类型
  server/       服务端模块、权限、适配器和公共工具
  cli/          命令行客户端
prisma/
  schema.prisma
  migrations/
scripts/
  smoke、部署检查、备份恢复和启动脚本
bin/
  CLI 入口
```

## 当前状态

Fuxktable 目前是可运行的内测版本，已具备轻量业务协同平台的核心闭环。它适合用于原型、内部工具、私有化试点和中小团队业务台账。

仍在持续建设的方向：

- 更完整的工作流定义和流程实例
- 独立 Dashboard/Widget 模块
- 更强的关系字段和公式能力
- 实时协作、历史版本、多人编辑
- API Token、Webhook、机器用户
- 更完整的生产运维、告警和恢复演练

## 安全说明

- 不要提交 `.env`、上传文件、备份文件、会话文件或运行日志
- 生产环境必须替换 `JWT_SECRET`
- 生产环境建议使用 HTTPS 并启用 Secure Cookie
- 权限相关 API、导出、仪表盘、公开表单和 CLI 路径均应走服务端权限校验

## 贡献

欢迎提交 Issue 和 Pull Request。建议在提交前运行：

```bash
npm run lint
npm run test
npm run build
```

如果涉及权限、导入导出、公开表单或部署配置，请额外运行：

```bash
npm run deploy:check
npm run smoke:test
npm run cli:smoke
```
