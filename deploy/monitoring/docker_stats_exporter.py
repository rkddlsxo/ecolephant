"""Lightweight read-only Docker Engine stats exporter for Prometheus/Alloy.

Grafana Alloy's built-in cAdvisor exporter only reads host cgroups on native
Linux Docker hosts and returns empty container labels on Docker Desktop
(Windows WSL2 / macOS). This stdlib-only exporter reads `/var/run/docker.sock`
directly (the same API `docker stats` uses) and emits standard cAdvisor metric
names (`container_cpu_usage_seconds_total`, `container_memory_working_set_bytes`)
so the same Grafana dashboard works identically on Windows, macOS, and Linux EC2.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import http.client
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import socket
import urllib.parse

DOCKER_SOCKET = os.environ.get("DOCKER_SOCKET", "/var/run/docker.sock")
EXPORTER_PORT = int(os.environ.get("EXPORTER_PORT", "9108"))


class UnixHTTPConnection(http.client.HTTPConnection):
    def __init__(self, socket_path: str, timeout: float = 5.0) -> None:
        super().__init__("localhost", timeout=timeout)
        self.socket_path = socket_path

    def connect(self) -> None:
        sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        sock.settimeout(self.timeout)
        sock.connect(self.socket_path)
        self.sock = sock


def docker_get_json(path: str, timeout: float = 5.0):
    conn = UnixHTTPConnection(DOCKER_SOCKET, timeout=timeout)
    try:
        conn.request("GET", path)
        resp = conn.getresponse()
        body = resp.read()
        if resp.status != 200:
            raise RuntimeError(f"Docker API {path} returned {resp.status}")
        return json.loads(body.decode("utf-8"))
    finally:
        conn.close()


def escape_label(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n")


def fetch_container_metric(container: dict) -> tuple[str, str, float, int] | None:
    cid = container.get("Id", "")
    names = container.get("Names") or []
    name = names[0].lstrip("/") if names else cid[:12]
    labels = container.get("Labels") or {}
    service = labels.get("com.docker.compose.service", "")
    if not cid or not name:
        return None
    try:
        encoded = urllib.parse.quote(cid, safe="")
        stats = docker_get_json(f"/containers/{encoded}/stats?stream=false&one-shot=true")
    except Exception:
        return None

    cpu_ns = stats.get("cpu_stats", {}).get("cpu_usage", {}).get("total_usage") or 0
    cpu_seconds = float(cpu_ns) / 1e9

    mem_stats = stats.get("memory_stats") or {}
    usage = int(mem_stats.get("usage") or 0)
    detail = mem_stats.get("stats") or {}
    inactive_file = int(detail.get("inactive_file", detail.get("total_inactive_file", 0)) or 0)
    working_set = max(0, usage - inactive_file)
    return (name, service, cpu_seconds, working_set)


def collect_metrics() -> str:
    containers = docker_get_json("/containers/json")
    lines = [
        "# HELP container_cpu_usage_seconds_total Cumulative CPU time consumed by container in seconds.",
        "# TYPE container_cpu_usage_seconds_total counter",
    ]
    mem_lines = [
        "# HELP container_memory_working_set_bytes Current working set memory usage of container in bytes.",
        "# TYPE container_memory_working_set_bytes gauge",
    ]
    if not containers:
        return "\n".join(lines + mem_lines) + "\n"

    with ThreadPoolExecutor(max_workers=8) as pool:
        results = [item for item in pool.map(fetch_container_metric, containers) if item is not None]

    for name, service, cpu_seconds, working_set in sorted(results, key=lambda row: row[0]):
        label_str = f'name="{escape_label(name)}",service="{escape_label(service)}"'
        lines.append(f"container_cpu_usage_seconds_total{{{label_str}}} {cpu_seconds:.6f}")
        mem_lines.append(f"container_memory_working_set_bytes{{{label_str}}} {working_set}")

    return "\n".join(lines + mem_lines) + "\n"


class MetricsHandler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        if self.path == "/health":
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            self.wfile.write(b"ok\n")
            return
        if self.path != "/metrics":
            self.send_response(404)
            self.end_headers()
            return
        try:
            payload = collect_metrics().encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        except Exception as exc:
            msg = f"error collecting docker stats: {exc}\n".encode("utf-8")
            self.send_response(500)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.end_headers()
            self.wfile.write(msg)

    def log_message(self, format: str, *args) -> None:
        return


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", EXPORTER_PORT), MetricsHandler)
    server.serve_forever()
