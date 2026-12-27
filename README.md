<div align="center">

<img src=".github/assets/header.png" alt="Kubek" width="45%" style="border-radius: 8px;" />

**A self-hosted control panel for Minecraft servers.**

Run all of your servers from one web UI: create them, tweak their configs, watch them, install plugins and mods, manage files and backups, and keep an eye on the console

<img src=".github/assets/demo.gif" alt="Kubek in action: console, command palette, plugin install, theme switch, AI assistant and the create server wizard" width="720" />

[![Docker Pulls](https://img.shields.io/docker/pulls/seeroy/kubek-minecraft-dashboard?logo=docker&label=pulls)](https://hub.docker.com/r/seeroy/kubek-minecraft-dashboard)
[![Image Size](https://img.shields.io/docker/image-size/seeroy/kubek-minecraft-dashboard/latest?logo=docker&label=image)](https://hub.docker.com/r/seeroy/kubek-minecraft-dashboard)
[![Release](https://img.shields.io/github/v/release/Seeroy/kubek-minecraft-dashboard?logo=github)](https://github.com/Seeroy/kubek-minecraft-dashboard/releases)
[![Stars](https://img.shields.io/github/stars/Seeroy/kubek-minecraft-dashboard?logo=github)](https://github.com/Seeroy/kubek-minecraft-dashboard/stargazers)

**English** · [Русский](README.ru.md)

[Features](#-features) · [AI assistant](#-ai-assistant) · [Roles & access](#-roles--access-levels-rbac) · [Extensions](#-extensions--blueprints-for-developers) · [Quick start](#-quick-start) · [Migrating](#-migrating-from-a-previous-version-1x---3x) · [Configuration](#-configuration) · [Build from source](#-build-from-source) · [API reference ↗](https://rest.wiki/?https://raw.githubusercontent.com/Seeroy/kubek-minecraft-dashboard/refs/heads/main/openapi.json)

</div>

---

## ✨ Features

### Servers

- Run as many servers as you like side by side: Vanilla, Paper, Purpur, Folia, Spigot, Fabric, NeoForge, Forge, Quilt, Bedrock, the Velocity and Waterfall proxies, or a plain custom jar
- Server types are grouped by game, and more games can be added as blueprints
- Start, stop, restart and type console commands, with output streamed live over WebSocket
- Duplicate a server, export it to a single file, or import one back. Sort servers into folders, and delete several at once when you're cleaning up
- New servers go through a short setup flow, and the matching Java runtime is downloaded automatically
- Modpacks install straight from Modrinth or from a `.mrpack` file, mods included
- Velocity networks: set up a proxy and its backend servers together, forwarding secret and all
- Each server runs as a host process or in its own Docker container, picked once at creation
- Launch options in one place: memory, Aikar's flags (a separate tuned set for Velocity and Waterfall), UTF-8 console output and the full JVM line if you want to edit it by hand

### Plugins & mods

- Search and install plugins (Bukkit/Spigot/Paper) and Fabric mods directly from Modrinth
- A badge shows up when something is out of date; updating is one click
- Dependencies are pulled in automatically, and there's a dependency tree so you can see what dragged in what
- Got a jar that isn't on Modrinth? Upload it

### Monitoring & diagnostics

- Per-server CPU, RAM and player counts in real time + host-level stats (CPU, memory, disks)
- Historical CPU/RAM charts, so you can look back instead of only at the current moment
- Player list with names, avatars and online status, read over the game's own query protocol (Java Query, Bedrock, Valve A2S and more through gamedig)
- One directory of every player across your servers, with a player card and quick actions
- The optional **Kubek Companion** plugin (Paper, Spigot, Purpur, Folia) adds TPS, lag sources, player ping and activity. Players won't notice it
- Log analysis catches the usual suspects — out of memory, port already in use, corrupt world, plugin/mod crashes, the wrong Java version — and the diagnostics panel offers a fix where it can

### Files, console & backups

- File manager with a Monaco editor (the one VS Code uses), drag-and-drop uploads, and archive create/extract
- Live console with command input and smart suggestions + separate viewer for older logs
- Create and restore backups of a single world or the whole server
- Retention policies per server or panel wide, with copies sent to S3 compatible storage. Pinned backups are never cleaned up

### Automation

- **Scheduler** — run things on a cron, on a simple interval, or just once at a set time. An action can be start/stop/restart, a console command, a backup, or an outgoing webhook. There's a cron preview and a per-task run history so you can tell what actually fired
- **Telegram bot** — notifications and remote control: OTP login, server controls, and even a create-server wizard
- **Notification center** — crashes, low TPS, failed backups, finished tasks, new sign-ins and new panel versions land in the panel inbox, and each category can go to Telegram as well

### Access control

- Multiple accounts with per-feature permissions (see [Roles & access levels](#-roles--access-levels-rbac) below) and optional per-server access
- Two-factor auth — a TOTP app or a tap-to-approve prompt in Telegram — and a list of your active sessions that you can revoke individually
- An audit log of who did what, searchable, filterable and exportable
- API keys for your scripts, plus a built-in MCP server so AI agents can work with the panel under the same permissions

### Make it yours

- A dashboard you can rearrange: drag-and-drop widgets for your servers, host resources, diagnostics and backups
- A command palette for jumping around from the keyboard
- Color themes, your own theme editor, and a streamer mode that hides personal data on screen
- Server types are described by **blueprints**, and a panel **extension system** can bolt on new features, UI, event handlers and even its own permissions. Both install in a couple of clicks from a catalog on GitHub
- Optional built-in FTP server
- Optional built-in SFTP server: same accounts and rights as FTP, encrypted
- Sleep mode: an empty server stops and wakes when someone joins
- World map from BlueMap, viewable in the panel even while the server is stopped
- Full English and Russian throughout

---

## 🤖 AI assistant

A chat built into the panel that knows your servers. It reads consoles, logs, configs and metrics on its own, and anything that would change a server waits for your confirmation first

- Works with OpenAI, Gemini, DeepSeek, Mistral, Groq, OpenRouter, a local Ollama or LM Studio, or any OpenAI compatible endpoint
- Plans multi step tasks, asks when something is unclear, takes screenshots and files as attachments and can search the web
- Ask it about a problem right from the diagnostics panel or a console line, or chat with it in the Telegram bot
- Access is a permission like any other: view to use it, manage to set up providers and keys

---

## 🔐 Roles & access levels (RBAC)

Access is split into areas, and each area has up to three levels: **view**, **change** and **manage**. A higher level includes the lower ones. Accounts get access through roles, extra grants on top, or both

| Area             | Levels               | What it covers                                   |
| ---------------- | -------------------- | ------------------------------------------------ |
| Console          | view, change         | Server console and full log, sending commands    |
| Power            | view, change, manage | Status, start / stop / restart, force kill       |
| Server settings  | view, change, manage | Settings, `server.properties`, core, delete      |
| Files            | view, change, manage | File manager, server logs and FTP                |
| Plugins and mods | view, change, manage | Installed list, catalog, install, remove         |
| Players          | view, change, manage | Whitelist, kick, operators and bans              |
| Backups          | view, change, manage | Download, create, restore and delete             |
| Scheduler        | view, change, manage | Scheduled tasks and their runs                   |
| Servers          | change, manage       | Create, import, duplicate, modpacks, folders     |
| Networks         | view, change, manage | Velocity networks                                |
| Accounts         | view, change, manage | Accounts and roles                               |
| Audit log        | view, manage         | The log and its rotation                         |
| Monitoring       | view                 | Host CPU / RAM / disk                            |
| Java             | view, change, manage | Installed versions, install, remove, custom Java |
| Storages         | view, manage         | Backup storages and their keys                   |
| Integrations     | manage               | Telegram bot, extensions and blueprints          |
| AI assistant     | view, manage         | Using the assistant, providers and keys          |
| Panel            | manage               | General settings, subnets, secrets, updates      |

Ready-made roles: **Viewer**, **Moderator**, **Operator** and **Server admin**. You can make your own, and dangerous rights are marked in the editor

On top of that, a non-admin account can be **restricted to specific servers**. The first eight areas then apply only to those servers, and such an account can only manage accounts within the same servers

Extensions can declare their own permissions, they show up in the editor next to the built-in ones

---

## 🧩 Extensions & blueprints (for developers)

Kubek is built to be extended from the outside, no fork required. **Blueprints** describe server types — how the server is fetched (a direct download, an installer like Forge's, or SteamCMD for Steam games), configured, launched and queried — and **extensions** bolt on whole features: new pages and UI, API routes, event handlers and their own permissions

Two SDKs with starter templates get you going in minutes:

| SDK                                                                       | npm                                                                                | Starter template                                                          |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| **Extension SDK** — add features, UI, API routes, events and permissions  | [`@kubekpanel/extension-sdk`](https://www.npmjs.com/package/@kubekpanel/extension-sdk) | [KubekPanel/extension-template](https://github.com/KubekPanel/extension-template) |
| **Blueprint SDK** — describe new server types (download, config, launch)  | [`@kubekpanel/blueprint-sdk`](https://www.npmjs.com/package/@kubekpanel/blueprint-sdk) | [KubekPanel/blueprint-template](https://github.com/KubekPanel/blueprint-template) |

---

## 🚀 Quick start

### One-line install (Linux / macOS)

```bash
curl -fsSL https://raw.githubusercontent.com/Seeroy/kubek-minecraft-dashboard/main/install.sh | bash
```

It detects your system and either downloads the native binary or sets up Docker. Then open **http://localhost:8000**. If that port is taken on the first run, Kubek moves up to the first free one (up to 8010) and keeps it

<details>
<summary>Install script options</summary>

```bash
# Force Docker Compose instead of a native binary
curl -fsSL .../install.sh | bash -s -- --docker

# Force the native binary (fails if your platform is unsupported)
curl -fsSL .../install.sh | bash -s -- --binary

# Custom directory / version / install without starting
curl -fsSL .../install.sh | bash -s -- --dir /opt/kubek --version v4.1.4 --no-run
```

</details>

### Docker (prebuilt image)

```bash
docker run -d --name kubek -p 8000:8000 -v kubek-data:/data seeroy/kubek-minecraft-dashboard:latest
```

### Prebuilt binary

Grab the latest binary for your OS from the [releases page](https://github.com/Seeroy/kubek-minecraft-dashboard/releases) and run it:

```bash
chmod +x Kubek-*-linux-x64
./Kubek-*-linux-x64
```

---

## 🔄 Migrating from a previous version (1.x - 3.x)

Coming from old Kubek? Migration is **semi-auto** — Kubek imports your old data on first launch, no separate tool required

1. Put your old install's files in Kubek's working directory (`/data` in Docker):
   - `config.json` — panel settings (language, FTP, Telegram bot, web port…)
   - `users.json` — accounts and their permissions
   - `servers/` — the whole folder, including `servers/servers.json` and each server's files
2. Start Kubek and **watch the console output**

What happens:

- ⚙️ **Settings** are imported into the new database
- 🎮 **Servers** are imported and their folders renamed to the new `servers/<uuid>` layout. The server jar and JVM flags (`-Xmx`/`-Xms`) are detected from the old start scripts automatically
- 👥 **Accounts** are migrated with their permissions, but **new passwords are generated** (old hashes can't be reversed). They are printed to the console once — save them immediately

After a successful import the old files are renamed to `*.migrated-backup` and migration won't run again. If something looks off, stop Kubek, restore those files, and start over

> Tip: make a copy of your old data before migrating :)

---

## ⚙️ Configuration

| Variable           | Default | Description                                                                                        |
| ------------------ | ------- | -------------------------------------------------------------------------------------------------- |
| `PORT`             | `8000`  | Web panel port (HTTP + WebSocket). Without it the first run takes the first free port from 8000 to 8010, later it can be changed in panel settings |
| `FTP_PORT`         | `21`    | Built-in FTP server port (when enabled)                                                            |
| `SFTP_PORT`        | `2022`  | Built-in SFTP server port (when enabled)                                                           |
| `TZ`               | `UTC`   | Container timezone                                                                                 |
| `TRUST_PROXY`      | `0`     | Number of reverse proxies in front of Kubek, see [Behind a reverse proxy](#behind-a-reverse-proxy) |
| `TRUST_CLOUDFLARE` | `0`     | Take the client IP from Cloudflare, see [Behind a reverse proxy](#behind-a-reverse-proxy)          |

On first launch Kubek creates the `kubek` admin account and prints its password to the console. It's shown only once, so save it right away. After you sign in, a short setup wizard walks you through the rest

### Data & persistence

Everything lives in the working directory (`/data` in Docker) — mount it as a volume to keep your data:

| Path             | Contents                        |
| ---------------- | ------------------------------- |
| `db.sql`         | Panel database (config, users…) |
| `sftp_host_key`  | SFTP server identity, clients remember it |
| `servers/`       | All Minecraft server files      |
| `backups/`       | Backup archives                 |
| `binaries/java/` | Auto-downloaded Java runtimes   |
| `logs/`          | Panel log: errors, stops, load  |

### Behind a reverse proxy

Behind Traefik, nginx, Caddy, Dokploy or Coolify the panel only sees the proxy's address, so the audit log, login rate limits and the subnet filter all get something like `10.0.1.4`. Tell Kubek what sits in front of it:

| Setup                                        | Variables                              |
| -------------------------------------------- | -------------------------------------- |
| Open straight to the internet                | nothing                                |
| One proxy (Traefik, nginx, Dokploy, Coolify) | `TRUST_PROXY=1`                        |
| Two proxies in a chain                       | `TRUST_PROXY=2`                        |
| Cloudflare (orange cloud) → proxy → Kubek    | `TRUST_PROXY=1` + `TRUST_CLOUDFLARE=1` |
| Cloudflare (orange cloud) → Kubek, no proxy  | `TRUST_CLOUDFLARE=1`                   |

- `TRUST_PROXY` makes Kubek read `X-Forwarded-For`, taking the address your own proxies appended (counted from the right). Entries further left come from the client and are ignored
- `TRUST_CLOUDFLARE` uses `CF-Connecting-IP`, but only when the request actually came from a [Cloudflare address](https://www.cloudflare.com/ips/). Requests that bypass Cloudflare keep their real address, so the header can't be spoofed
- Don't set them without a proxy: anyone could then fake their IP and slip past the subnet filter
- If the subnet filter is on, double-check it after enabling: it starts matching real client addresses instead of the proxy's

### Ports & Minecraft servers

Each Minecraft server uses its own port (`25565` by default). Publish each one in `docker-compose.yml`, or on Linux use `network_mode: host` to expose them all at once

### Running servers in Docker

<details>
<summary>Servers can run as Docker containers instead of host processes</summary>

Servers can run as Docker containers (`itzg/minecraft-server`) instead of host processes. The bundled cores are dual-capable: the same blueprint runs native or in Docker, and the panel freezes the choice per server at creation

- Mount the host docker socket into the panel (`/var/run/docker.sock`, see `docker-compose.yml`) or set `DOCKER_HOST`
- The `serverRuntime` setting controls the default: `auto` (Docker when the daemon is up, else native), `native`, or `docker`
- Each server keeps using `./servers/<id>` on disk, bind-mounted into the container at `/data`, so files, logs, backups and plugins work unchanged. File ownership is handled via `PUID`/`PGID`
- The daemon is the host's, so when the panel itself runs in Docker the server data path must match between host and panel container (see the note in `docker-compose.yml`)

</details>

---

## 🛠️ Build from source

Requires [Bun](https://bun.sh)

```bash
git clone https://github.com/Seeroy/kubek-minecraft-dashboard.git
cd kubek-minecraft-dashboard

bun install
(cd frontend && bun install)
(cd backend && bun install)

bun run build                 # all platforms → dist/
bun run build --platform linux # one platform only
bun run build --platform native # current arch (used by Docker)
```

Or run it with Docker Compose, which builds the image from this checkout:

```bash
docker compose up -d
```

Or build the Docker image yourself:

```bash
docker build -t kubek .
docker buildx build --platform linux/amd64,linux/arm64 -t kubek .
```

---
