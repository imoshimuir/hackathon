# MCP Connections Dashboard

A real-time visualization and monitoring dashboard for Model Context Protocol (MCP) server connections across your development environment.

![Next.js](https://img.shields.io/badge/Next.js-16.1-black) ![React](https://img.shields.io/badge/React-19-blue) ![TypeScript](https://img.shields.io/badge/TypeScript-5-blue)

## Overview

This tool provides a unified view of all MCP servers configured across multiple AI clients (Cursor, Claude Desktop, Claude Code, VS Code) on your machine. It visualizes the connection topology, logs all MCP traffic in real-time, and provides analytics on tool usage patterns.

## Technical Implementation

### Architecture

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           Next.js App (React 19)                        │
├─────────────────────────────────────────────────────────────────────────┤
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────────────────────┐  │
│  │   McpGraph  │    │ ActivityLog │    │      ServerDetails          │  │
│  │  (xyflow)   │    │ (recharts)  │    │                             │  │
│  └──────┬──────┘    └──────┬──────┘    └─────────────────────────────┘  │
│         │                  │                                            │
│         ▼                  ▼                                            │
│  ┌─────────────────────────────────────────────────────────────────┐   │
│  │                      API Routes (Next.js)                        │   │
│  │   /api/mcp          /api/mcp/logs                                │   │
│  └──────┬──────────────────┬────────────────────────────────────────┘   │
└─────────┼──────────────────┼────────────────────────────────────────────┘
          │                  │
          ▼                  ▼
   ┌─────────────┐    ┌─────────────────────────────────────────────┐
   │   Scanner   │    │            MCP Proxy (stdio)                │
   │ (config     │    │  Intercepts JSON-RPC traffic between        │
   │  discovery) │    │  clients and servers, logs to JSONL         │
   └─────────────┘    └─────────────────────────────────────────────┘
```

### Core Components

#### 1. Configuration Scanner (`lib/scanner.ts`)

Discovers MCP server configurations from multiple sources:

| Source | Config Path |
|--------|-------------|
| Cursor (Global) | `~/.cursor/mcp.json` |
| Cursor (Project) | `~/.cursor/projects/<name>/mcp.json` |
| Claude Desktop | `~/.config/Claude/claude_desktop_config.json` |
| Claude Code | `~/.claude.json` (user + project-level) |
| VS Code | `~/.vscode/mcp.json` |
| Project-local | `~/projects/<name>/.cursor/mcp.json` |

The scanner parses each config format, extracts server definitions (command, args, env), and masks sensitive environment variables.

#### 2. MCP Logging Proxy (`scripts/mcp-proxy.mjs`)

A transparent stdio proxy that wraps any MCP server command:

```bash
MCP_SERVER_NAME=myserver node mcp-proxy.mjs npx -y @modelcontextprotocol/server-filesystem
```

**How it works:**
- Spawns the actual MCP server as a child process
- Intercepts stdin (client→server) and stdout (server→client) streams
- Parses JSON-RPC messages and logs them to `~/.local/share/mcp-logs/<server>.jsonl`
- Tracks request/response correlation via message IDs
- Captures client identity from the `initialize` handshake
- Passes through all traffic unmodified

**Log entry structure:**
```typescript
{
  ts: string;           // ISO timestamp
  server: string;       // Server name
  direction: "client_to_server" | "server_to_client" | "lifecycle";
  method?: string;      // JSON-RPC method
  id?: number;          // Request ID for correlation
  toolName?: string;    // Unwrapped tool name for tools/call
  toolArgs?: object;    // Tool arguments
  result_size?: number; // Response payload size
  client?: string;      // Client name (cursor-vscode, claude-code, etc.)
}
```

#### 3. Interactive Graph Visualization (`components/McpGraph.tsx`)

Built with **@xyflow/react** (React Flow), renders a node-edge graph:

- **Laptop Node**: Central host machine
- **Source Nodes**: Config file sources (Cursor, Claude, etc.)
- **Server Nodes**: Individual MCP servers (selectable for details)
- **Client Nodes**: Connected clients with request counts

Layout algorithm positions nodes in columns (Laptop → Sources → Servers → Clients) with automatic vertical centering based on connection density.

#### 4. Activity Log & Analytics (`components/ActivityLog.tsx`)

Real-time log viewer with two modes:

**Log View:**
- Streams entries from `/api/mcp/logs` with 3-second polling
- Color-coded direction badges (REQ →, ← RES, SYS)
- Expandable JSON payload inspection
- Server-based filtering

**Stats View:**
- Aggregated metrics: requests, responses, tool calls, file operations, errors
- Time-series area chart (1-minute buckets) using **recharts**
- Top methods breakdown
- Per-server activity distribution

#### 5. Human-Readable Summaries (`lib/summarize.ts`)

Transforms raw MCP log entries into readable descriptions:

```
tools/call {name: "read_file", arguments: {path: "/foo/bar/baz.ts"}}
  → "Read .../bar/baz.ts"

tools/call {name: "create_pull_request", arguments: {owner: "x", repo: "y", title: "Fix bug"}}
  → "Create PR 'Fix bug' on x/y"
```

Covers filesystem tools, GitHub tools, and standard MCP methods.

### API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/mcp` | GET | Scans and returns all MCP configurations |
| `/api/mcp/logs` | GET | Returns logged MCP traffic (supports `?server=` and `?limit=` params) |

### Key Dependencies

- **@xyflow/react** - Interactive node-based graph visualization
- **recharts** - Composable charting library for activity stats
- **better-sqlite3** - (Available for future persistence features)
- **Next.js 16** - React framework with App Router
- **Tailwind CSS 4** - Utility-first styling

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the dashboard.

### Enabling MCP Logging

To capture MCP traffic, wrap your server commands with the proxy. In your MCP config:

```json
{
  "mcpServers": {
    "filesystem": {
      "command": "node",
      "args": ["/path/to/mcp-proxy.mjs", "npx", "-y", "@modelcontextprotocol/server-filesystem", "/allowed/path"],
      "env": {
        "MCP_SERVER_NAME": "filesystem"
      }
    }
  }
}
```

Logs are written to `~/.local/share/mcp-logs/` as JSONL files.

## Project Structure

```
├── app/
│   ├── api/
│   │   └── mcp/
│   │       ├── route.ts        # Config scanner endpoint
│   │       └── logs/route.ts   # Log reader endpoint
│   ├── page.tsx                # Main dashboard page
│   └── globals.css             # Tailwind styles
├── components/
│   ├── McpGraph.tsx            # React Flow graph
│   ├── ActivityLog.tsx         # Log viewer + stats
│   ├── ServerDetails.tsx       # Server info panel
│   ├── LaptopNode.tsx          # Host machine node
│   ├── SourceNode.tsx          # Config source node
│   ├── ServerNode.tsx          # MCP server node
│   └── ClientNode.tsx          # Client node
├── lib/
│   ├── scanner.ts              # Config discovery logic
│   ├── summarize.ts            # Log entry summarization
│   └── types.ts                # TypeScript interfaces
└── scripts/
    └── mcp-proxy.mjs           # Stdio logging proxy
```

## License

MIT
