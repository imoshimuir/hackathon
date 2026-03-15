"use client";

import { useCallback, useEffect, useState } from "react";
import type { McpServer, ScanResult, McpClient, LogsResult, CursorActivityResult } from "@/lib/types";
import McpGraph from "@/components/McpGraph";
import ServerDetails from "@/components/ServerDetails";
import ActivityLog from "@/components/ActivityLog";
import SuspiciousAlerts from "@/components/SuspiciousAlerts";

export default function Home() {
  const [data, setData] = useState<ScanResult | null>(null);
  const [clients, setClients] = useState<McpClient[]>([]);
  const [cursorStats, setCursorStats] = useState<CursorActivityResult["stats"] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedServer, setSelectedServer] = useState<McpServer | null>(null);
  const [showActivity, setShowActivity] = useState(false);
  const [alertCount, setAlertCount] = useState(0);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [mcpRes, logsRes, cursorRes] = await Promise.all([
        fetch("/api/mcp"),
        fetch("/api/mcp/logs?limit=500"),
        fetch("/api/cursor/activity?limit=100"),
      ]);
      if (!mcpRes.ok) throw new Error(`HTTP ${mcpRes.status}`);
      const json: ScanResult = await mcpRes.json();
      setData(json);

      const mcpClients: McpClient[] = [];
      if (logsRes.ok) {
        const logsData: LogsResult = await logsRes.json();
        mcpClients.push(...(logsData.clients || []));
      }

      // Add Cursor as a client if we have activity
      if (cursorRes.ok) {
        const cursorData: CursorActivityResult = await cursorRes.json();
        setCursorStats(cursorData.stats);
        
        const cursorWrites = cursorData.stats.totalWrites + cursorData.stats.totalDeletes;
        if (cursorWrites > 0) {
          // Check if cursor-vscode already exists from MCP logs
          const existingCursor = mcpClients.find(c => c.name === "cursor-vscode");
          if (existingCursor) {
            existingCursor.requestCount += cursorWrites;
          } else {
            mcpClients.push({
              name: "cursor-vscode",
              version: "native",
              servers: [],
              requestCount: cursorWrites,
            });
          }
        }
      }

      setClients(mcpClients);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to fetch");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const totalServers =
    data?.sources.reduce((acc, s) => acc + s.servers.length, 0) ?? 0;
  const activeSources =
    data?.sources.filter((s) => s.exists && s.servers.length > 0).length ?? 0;

  return (
    <div className="h-screen flex flex-col bg-zinc-950">
      <header className="flex items-center justify-between px-6 py-4 border-b border-zinc-800/80 bg-zinc-950/80 backdrop-blur-sm z-10">
        <div className="flex items-center gap-4">
          <h1 className="text-xl font-bold text-zinc-100 tracking-tight">
            MCP Connections
          </h1>
          {data && (
            <div className="flex items-center gap-3 text-xs text-zinc-500">
              <span className="bg-emerald-950/50 text-emerald-400 px-2 py-0.5 rounded-full border border-emerald-800/40">
                {activeSources} source{activeSources !== 1 ? "s" : ""}
              </span>
              <span className="bg-violet-950/50 text-violet-400 px-2 py-0.5 rounded-full border border-violet-800/40">
                {totalServers} server{totalServers !== 1 ? "s" : ""}
              </span>
              {clients.length > 0 && (
                <span className="bg-orange-950/50 text-orange-400 px-2 py-0.5 rounded-full border border-orange-800/40">
                  {clients.length} client{clients.length !== 1 ? "s" : ""}
                </span>
              )}
              {cursorStats && (cursorStats.totalWrites > 0 || cursorStats.totalDeletes > 0) && (
                <span className="bg-indigo-950/50 text-indigo-400 px-2 py-0.5 rounded-full border border-indigo-800/40">
                  {cursorStats.totalWrites} write{cursorStats.totalWrites !== 1 ? "s" : ""}
                </span>
              )}
              <span className={`px-2 py-0.5 rounded-full border ${alertCount > 0 ? "bg-red-950/50 text-red-400 border-red-800/40 animate-pulse" : "bg-zinc-800/50 text-zinc-500 border-zinc-700/40"}`}>
                {alertCount} alert{alertCount !== 1 ? "s" : ""}
              </span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-3">
          {data && (
            <span className="text-xs text-zinc-600">
              Scanned {new Date(data.scannedAt).toLocaleTimeString()}
            </span>
          )}
          <button
            onClick={() => setShowActivity(!showActivity)}
            className={`px-3 py-1.5 text-sm font-medium rounded-lg border transition-colors ${
              showActivity
                ? "bg-violet-900/50 text-violet-300 border-violet-700"
                : "bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700 hover:text-zinc-100"
            }`}
          >
            Activity
          </button>
          <button
            onClick={fetchData}
            disabled={loading}
            className="px-3 py-1.5 text-sm font-medium rounded-lg bg-zinc-800 text-zinc-300 border border-zinc-700 hover:bg-zinc-700 hover:text-zinc-100 transition-colors disabled:opacity-50"
          >
            {loading ? "Scanning..." : "Refresh"}
          </button>
        </div>
      </header>

      <main className="flex-1 relative">
        {loading && !data && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-zinc-500 text-sm">
              Scanning for MCP configurations...
            </div>
          </div>
        )}

        {error && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-red-400 text-sm bg-red-950/30 border border-red-800/40 rounded-lg px-4 py-3">
              Error: {error}
            </div>
          </div>
        )}

        {data && data.sources.length > 0 && (
          <McpGraph
            sources={data.sources}
            hostname={data.hostname}
            clients={clients}
            onSelectServer={setSelectedServer}
          />
        )}

        <ServerDetails
          server={selectedServer}
          onClose={() => setSelectedServer(null)}
        />

        <ActivityLog
          visible={showActivity}
          onClose={() => setShowActivity(false)}
        />

        <SuspiciousAlerts onAlertCount={setAlertCount} />
      </main>
    </div>
  );
}
