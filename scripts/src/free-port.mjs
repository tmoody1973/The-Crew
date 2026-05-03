#!/usr/bin/env node
import { readFileSync, readdirSync, readlinkSync } from "node:fs";

const port = Number(process.argv[2] ?? process.env.PORT);
if (!port || Number.isNaN(port)) {
  console.error("free-port: usage: free-port.mjs <port>");
  process.exit(2);
}

const portHex = port.toString(16).toUpperCase().padStart(4, "0");

function findInodes() {
  const inodes = new Set();
  for (const file of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    let data;
    try {
      data = readFileSync(file, "utf8");
    } catch {
      continue;
    }
    const lines = data.split("\n").slice(1);
    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 10) continue;
      const localAddr = parts[1];
      const state = parts[3];
      if (state !== "0A") continue;
      const localPortHex = localAddr.split(":")[1];
      if (localPortHex === portHex) {
        inodes.add(parts[9]);
      }
    }
  }
  return inodes;
}

function findPids(inodes) {
  const pids = new Set();
  if (inodes.size === 0) return pids;
  const myPid = String(process.pid);
  for (const pid of readdirSync("/proc")) {
    if (!/^\d+$/.test(pid) || pid === myPid) continue;
    let fds;
    try {
      fds = readdirSync(`/proc/${pid}/fd`);
    } catch {
      continue;
    }
    for (const fd of fds) {
      let target;
      try {
        target = readlinkSync(`/proc/${pid}/fd/${fd}`);
      } catch {
        continue;
      }
      const m = target.match(/^socket:\[(\d+)\]$/);
      if (m && inodes.has(m[1])) {
        pids.add(Number(pid));
        break;
      }
    }
  }
  return pids;
}

const inodes = findInodes();
const pids = findPids(inodes);

if (pids.size === 0) {
  process.exit(0);
}

for (const pid of pids) {
  try {
    process.kill(pid, "SIGTERM");
    console.error(`free-port: sent SIGTERM to pid ${pid} on port ${port}`);
  } catch (err) {
    console.error(`free-port: failed to SIGTERM pid ${pid}: ${err.message}`);
  }
}

const deadline = Date.now() + 2000;
while (Date.now() < deadline) {
  await new Promise((r) => setTimeout(r, 100));
  if (findInodes().size === 0) {
    process.exit(0);
  }
}

for (const pid of findPids(findInodes())) {
  try {
    process.kill(pid, "SIGKILL");
    console.error(`free-port: sent SIGKILL to pid ${pid} on port ${port}`);
  } catch (err) {
    console.error(`free-port: failed to SIGKILL pid ${pid}: ${err.message}`);
  }
}

await new Promise((r) => setTimeout(r, 200));

if (findInodes().size > 0) {
  console.error(
    `free-port: port ${port} is still in use after SIGKILL; aborting startup`,
  );
  process.exit(1);
}

process.exit(0);
