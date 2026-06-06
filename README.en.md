# Fuxktable

> A lightweight business collaboration platform built on top of multidimensional tables. Fuxktable brings operational databases, forms, automations, notifications, approval tasks, business app pages, and permission governance into one self-hostable system.

English | [中文](./README.md)

![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-6-2d3748?logo=prisma)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white)

## Overview

Fuxktable is a self-hostable business data platform for small and medium-sized teams. It is more than a CRUD table app: it combines multidimensional tables, business app pages, public forms, automations, notifications, approval states, and a permission center into a practical collaboration workspace.

It can be used to build:

- CRM customer and follow-up tracking
- OA-style approval, leave, procurement, and administration records
- ERP Lite purchasing, inventory, and supplier management
- Project collaboration and task tracking
- Public form collection and internal processing
- Business-facing app pages and data portals

## Features

### Multidimensional Tables

- Workspace, Base, Table, Field, Record, and View data model
- Grid, Kanban, Calendar, Gantt, Dashboard, and Form views
- Text, long text, number, single select, multi select, date, checkbox, user, and attachment fields
- Linked records, lookup, rollup, and formula fields
- Batch create, batch update, soft delete, CSV/Excel import, and view export
- Record detail drawer, comments, activity stream, and notifications

### Business App Mode

- Business App, App Page, and App Block
- Multi-page navigation, page templates, page duplication, and page ordering
- Blocks for summaries, table entries, record lists, form links, approval inboxes, quick links, recent activity, and text
- Block create, edit, sort, delete, and width configuration
- Solution templates can generate ready-to-use business app pages

### Forms, Automations, and Approvals

- Public share links for Form views
- External submissions are written into the target table
- Automations triggered by record creation or updates
- Automation actions for comments, record updates, and notifications
- Approval MVP based on an approval-state field
- Submit, approve, reject, and reopen approval states
- Approval inbox available in app pages and CLI

### Permission Center

Fuxktable includes a unified permission center designed to answer: who can see what, why they can see it, and which actions they can perform.

Supported capabilities:

- Workspace roles: owner, admin, editor, viewer
- App/Table visibility: workspace-visible or explicitly authorized
- App/Table member roles: manager, editor, viewer
- View visibility
- Field read, update, and manage role matrix
- Record scopes: all records, creator, user field, and conditional rules
- Role-specific record scope overrides
- Table-level risk policies for delete, import, export, attachment download, view copy, automation, and sharing
- App Dashboard access policy
- App page copy policy
- Workspace invitations, unregistered-email invitations, and auto-join after registration
- Workspace ownership transfer
- Permission presets for workspace, app-limited, and table-limited access
- Impact preview before sensitive permission changes
- Permission audit log, filtering, CSV export, and rollback helpers
- Governance dashboard for member baseline, resource exposure, data restriction, high-risk actions, and audit retention

The permission overview page explains effective permissions per member, including visible resources, hidden resources, field/view/record restrictions, and high-risk actions.

## Tech Stack

- Frontend: Next.js App Router, React, Tailwind CSS, lucide-react
- Backend: Next.js Route Handlers, Prisma, Zod
- Database: PostgreSQL
- Auth: Cookie session, JWT, bcrypt
- CLI: Commander, JSON-first API client
- Runtime: Node.js, Docker Compose
- Testing: Vitest, HTTP smoke tests, CLI smoke tests

## Getting Started

### Requirements

- Node.js 20+
- npm 10+
- PostgreSQL 16+
- Docker is optional, but recommended for the local database

### Local Development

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

Open:

```text
http://localhost:3000
```

### Useful Commands

```bash
npm run lint
npm run test
npm run build
npm run deploy:check
npm run smoke:test
npm run cli:smoke
npm run cli -- --help
```

Production-style local start:

```bash
npm run build
npm run start
```

Use `npm run start` for production builds. It prepares the standalone runtime directory and static assets, avoiding static asset path issues that may happen when running `.next/standalone/server.js` directly.

## CLI

The CLI is designed for scripts and AI automation. It is non-interactive by default and returns JSON-oriented output.

```bash
npm run cli -- health
npm run cli -- ready
npm run cli -- version-info
npm run cli -- auth login --email owner@example.com --password <password>
```

Bootstrap a basic workspace:

```bash
npm run cli -- ai bootstrap \
  --email ai@example.com \
  --password <password> \
  --workspace "AI Workspace" \
  --base "AI Base" \
  --table "Tasks"
```

Common resource operations:

```bash
npm run cli -- workspace list
npm run cli -- template list
npm run cli -- app create --workspace-id <workspaceId> --base-id <baseId> --name "Business App"
npm run cli -- table access --id <tableId> --visibility private
npm run cli -- record list --table-id <tableId> --page-size 50
npm run cli -- view export --id <viewId> --out ./exports/tasks.csv
```

Complex JSON arguments support `@file.json`:

```bash
npm run cli -- record create --table-id <tableId> --values @record-values.json
```

## Deployment

### Docker Compose

```bash
cp .env.production.example .env.production
# Update JWT_SECRET, DATABASE_URL, APP_URL, SESSION_COOKIE_SECURE, and other production settings

docker compose build
docker compose run --rm app npx prisma migrate deploy
docker compose run --rm app npm run deploy:check
docker compose up -d
```

### Production Checks

`npm run deploy:check` validates:

- Database connectivity
- Upload directory writability
- Critical production configuration
- Weak or placeholder JWT_SECRET values
- APP_URL, Secure Cookie, and CORS settings

## Project Structure

```text
src/
  app/          Next.js pages and API routes
  components/   Frontend components
  lib/          Shared frontend utilities and types
  server/       Server modules, permissions, adapters, and common utilities
  cli/          Command-line client
prisma/
  schema.prisma
  migrations/
scripts/
  Smoke tests, deployment checks, backup/restore, and startup scripts
bin/
  CLI entry point
```

## Status

Fuxktable is currently an internal-test-ready build with the core loop of a lightweight business collaboration platform. It is suitable for prototypes, internal tools, self-hosted trials, and operational data systems for small teams.

Areas still under active development:

- Full workflow definitions and workflow instances
- Standalone Dashboard/Widget module
- Stronger relationship fields and formula capabilities
- Real-time collaboration, history, and multi-user editing
- API tokens, webhooks, and machine users
- More complete production operations, alerting, and recovery drills

## Security Notes

- Do not commit `.env`, uploaded files, backups, session files, or runtime logs
- Replace `JWT_SECRET` in production
- Use HTTPS and Secure Cookie in production
- Permission-related APIs, exports, dashboards, public forms, and CLI paths should always go through server-side permission checks

## Contributing

Issues and pull requests are welcome. Before submitting changes, run:

```bash
npm run lint
npm run test
npm run build
```

If your change touches permissions, imports/exports, public forms, or deployment configuration, also run:

```bash
npm run deploy:check
npm run smoke:test
npm run cli:smoke
```
