<div align="center">

# 👁️ ARGUS Console

**The dashboard for ARGUS, a distributed AI home security system built on Raspberry Pi camera nodes.**

Watch every camera, review what the AI flags, control the nodes and run federated training,
from a computer or a phone on your own network.

![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38BDF8?logo=tailwindcss&logoColor=white)
![Raspberry Pi](https://img.shields.io/badge/Raspberry_Pi-5-A22846?logo=raspberrypi&logoColor=white)

<img src="docs/screenshots/overview.png" alt="Overview: summary cards, live cameras and node temperatures" width="100%">
<br><sub>Overview</sub>

</div>

---

## ✨ Features

| | |
|---|---|
| 🎥 **Every camera on one screen** | Live video, FPS, accelerator, model version and temperature per node, with an **Enlarge** view |
| 🚨 **Alerts** | Only what a node judged unusual, with confirm and correct |
| 💬 **Discord alerts** | Sent by the server with no browser open. **Text only**: no pictures or video |
| 🧠 **Federated rounds** | Start a round and watch it live, review every finished round, and a **Learn More** tab explaining the method |
| 🎛️ **Node controls** | Turn camera streaming on or off, per node or all at once, and move a node to another Wi-Fi |
| 🌡️ **Thermal and power** | Temperature, throttling, fan, power draw and input voltage, with CSV export |
| 🔎 **Finds the nodes itself** | Searches the local network and matches each node by name, so new networks need no editing |
| 🔐 **Sign-in** | Checked by the node, then kept in a signed cookie that cannot be forged |
| 📱 **Phone ready** | Bottom navigation bar and layouts made for small screens |

## 📸 Screenshots

<div align="center">
  <img src="docs/screenshots/login.png" alt="Sign-in screen" width="70%"><br><sub><b>Sign in</b></sub>
  <br><br>
  <img src="docs/screenshots/phone-login.png" alt="Sign-in on a phone" width="30%">
</div>

## 🧩 How it fits together

```mermaid
flowchart LR
    Pi["Camera nodes<br/>Raspberry Pi 5<br/>on-device detection"]
    Server["Dashboard server<br/>Next.js on your computer"]
    Browser["Browser<br/>computer or phone"]
    Discord["Discord channel"]
    Disk[("data/<br/>history and state")]

    Pi -- "status, events, video" --> Server
    Server --> Browser
    Pi -- "live events (WebSocket)" --> Browser
    Server -- "streaming and Wi-Fi controls" --> Pi
    Runner["Round runner<br/>on the Flower PC"] <--> Server
    Server -- "text-only alerts" --> Discord
    Server <--> Disk
```

Detection and training run on the nodes. A round is started from the dashboard and carried out by a
separate **round runner** on the computer that hosts the Flower server.

## 🚀 Quick start

**You need:** [Node.js](https://nodejs.org) **22.18 or newer**, and a computer on the **same network** as the camera nodes.

```bash
git clone https://github.com/adam9798/argus-dashboard.git
cd argus-dashboard
npm install
cp .env.local.example .env.local     # Windows: copy .env.local.example .env.local
npm run dev
```

Open **http://localhost:3000** and sign in with a node's username and password.

In `.env.local`:

1. Set `ARGUS_NODES` to your node names, as each node reports them (`Node A`, `Node B`, …).
   The addresses may be out of date; the dashboard finds the real ones.
2. For Discord alerts, add `ARGUS_DISCORD_WEBHOOK_URL`. Ask whoever runs the channel.

> **Keep `.env.local` private.** It is ignored by git. Anyone with the webhook address can post to your channel.

### Production mode

Use this for daily running and demos. It is faster, and needs a rebuild after code changes.

```bash
npm run build
npm run start
```

### Open it on a phone or another computer

1. Start with `npm run dev -- -H 0.0.0.0` (or `npm run start -- -H 0.0.0.0`).
2. Browse to `http://<this-computer's-IP>:3000`.
3. On Windows, allow the port once, in an administrator PowerShell, on a **private** network only:

```powershell
New-NetFirewallRule -DisplayName "ARGUS dashboard" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private -RemoteAddress LocalSubnet
```

Restart the dashboard after moving to another network.

## ⚙️ Settings

All optional except where noted. See [`.env.local.example`](.env.local.example).

| Variable | Purpose |
|---|---|
| `ARGUS_NODES` | `Name=URL`, comma separated. Signing in to a **listed** name opens the console |
| `ARGUS_DISCORD_WEBHOOK_URL` | Where alerts are sent. Unset turns alerts off |
| `ARGUS_DASHBOARD_URL` | Link used in alerts. Defaults to this computer's current address |
| `ARGUS_ALERT_USER`, `ARGUS_ALERT_PASS` | A node sign-in for background alerts and round saving, if nodes require one |
| `ARGUS_RUNNER_TOKEN` | Shared secret with the round runner, 32+ characters. Needed to start live rounds |
| `ARGUS_FLOWER_API` | The federated aggregator's REST address. Default `http://localhost:8090` |
| `ARGUS_DISCOVERY=off` | Stops the automatic network search (the **Find nodes** button still works) |
| `ARGUS_FL_SAVER=off` | Stops the background copy of each node's latest round |
| `ARGUS_NODE_PORT` | The nodes' API port. Default `8000` |
| `ARGUS_SESSION_SECRET` | Cookie signing key. Made automatically if unset |
| `AUTH_COOKIE_SECURE` | `true` only when served over HTTPS |
| `ARGUS_FL_DATA_DIR`, `ARGUS_SWIPE_DATA_DIR`, `ARGUS_ALERTS_DATA_DIR`, `ARGUS_NODES_FILE`, `ARGUS_SESSION_SECRET_FILE` | Move saved data elsewhere |
| `NEXT_PUBLIC_API_BASE_URL`, `NEXT_PUBLIC_WS_EVENTS_URL` | Fallbacks for a single node when `ARGUS_NODES` is unset |

## 💾 Your data

Everything the dashboard saves is in `data/` on the computer that runs it, and is ignored by git:
round history, alert state, found node addresses and the signing key.
Copy that folder to move to another computer.

**One dashboard per webhook:** two running at once send every alert twice.

## 🧠 Live federated rounds

The **Federated** page starts a round and follows it from start to scoring.

1. The Flower server and the **round runner** (`fl_own/live_runner.py`, kept outside this repository)
   run on the training computer.
2. Set the same `ARGUS_RUNNER_TOKEN` (32+ characters) in the dashboard's `.env.local` and for the runner.
3. Sign in to a node with an **admin** account, then press **Start**. Nodes forget sign-ins when they
   restart, so sign in again if asked.

If the runner is not connected, the page says it is offline and nothing starts. Finished rounds are
kept in `data/federated/rounds.json`.

### Older history

An earlier version showed a different history (`data/federated/history.json`). It is still saved in
the background but no page shows it. `scripts/collect-fl-rounds.py` and
`scripts/import-fl-rounds.mjs` import a node's older rounds into that file.

## 🧪 Working without hardware

`npm run mock-backend` starts a fake node on port 8000 that accepts any sign-in. Comment out
`ARGUS_NODES`, set `NEXT_PUBLIC_API_BASE_URL=http://localhost:8000` and `ARGUS_DISCOVERY=off`.
It has no camera, and **its data is invented**: never present it as real.

## 🗂️ Project layout

```
app/
  login/              sign-in
  dashboard/          overview, alerts, federated, controls, thermal, settings
                      (label and swipe now redirect to the overview)
  api/argus/          server-side proxy to the nodes (allow-listed paths only)
  api/auth|fl|swipe|alerts|discovery/
components/           shell, overview, node panels, federated, controls
hooks/                live feed, node health, node list, node controls
lib/
  session.ts          signed session cookies
  discovery/          network search
  alerts/             Discord watcher, retries, dead-letter log
  fl/                 live round state, round history and scoring
  nodeControls.ts     streaming and Wi-Fi request checks
instrumentation.ts    starts the background services
proxy.ts              page guard
scripts/              mock node, round import
tests/                round arithmetic (node --test tests/roundMath.test.ts)
```

## 🔌 What a node must provide

`POST /api/login` · `GET /api/status` · `GET /api/events` · `POST /api/events/{id}/label` ·
`WS /ws/events` · `GET /api/camera/stream` · `GET /api/system/thermal[/history]` ·
`GET|POST /api/node/streaming` · `GET|POST /api/node/wifi` ·
`GET /api/federated/{samples,round,head,head/versions}`

A node with older software shows controls and power readings as not supported.

## ⚠️ Good to know

- The dashboard is built for a **home network over plain HTTP**. Do not expose it to the internet.
- Its sign-in protects the dashboard. **Each camera node must be secured on its own.**
- Node search trusts the names nodes report, so run it on networks you trust.
- Alerts arrive within a few seconds, while the dashboard computer is on and can reach the nodes and the internet.

See [CHANGES.md](CHANGES.md) for what changed in this version.
