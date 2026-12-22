"""连通性测试用的假后端：形状与新 pxb7/server/app.py 对齐。

提供：GET /api/status、POST /api/pause、/api/resume、/api/monitor/start、/api/monitor/stop、
GET /api/config、POST /api/config。
只用于验证「浏览器页面 → Vite 代理 → /api/*」链路，不会访问平台，也不会下单。

启动： python scripts/stub-api.py
"""
import json
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

state = {"paused": False, "running": True, "started": time.time()}

cfg = {
    "target": {
        "game_id": "10371",
        "game_name": "三角洲行动",
        "price_min": 0,
        "price_max": 800,
        "fresh_window_sec": 300,
        "login_filter": "QQ",
    },
    "poll": {
        "interval_ms": 1400,
        "page_size": 16,
        "fetch_mode": "unlimited",
        "use_proxy": True,
        "list_window_minutes": 5,
        "unlimited": {"l3_every_n_rounds": 30},
    },
    "order": {"auto_from_hit": True, "min_profit": 0, "dry_run": True},
    "proxy": {"pool": {"api": "http://stub.example/api?time=1", "sessions": 2, "ttl_sec": 60}},
    "race": {
        "enabled": True,
        "pool": "全部 A~E",
        "pool_size": 3,
        "warm_timeout_sec": 15,
        "delays_ms": [0, 150, 300],
    },
}


def _merge(base, patch):
    for k, v in (patch or {}).items():
        if isinstance(v, dict) and isinstance(base.get(k), dict):
            _merge(base[k], v)
        else:
            base[k] = v
    return base


class H(BaseHTTPRequestHandler):
    def _json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/api/status"):
            self._json({
                "uptime": int(time.time() - state["started"]),
                "rounds": 7,
                "errors": 0,
                "seen": 3,
                "hits": 1,
                "orders_count": 2,
                "paid": 1,
                "last_round_ms": 300.0,
                "last_error": "",
                "paused": state["paused"],
                "running": state["running"],
                "candidates": [],
                "orders": [],
                "events": [],
                "latency": {"p50": 210.0, "p95": 260.0, "n": 7, "sessions": 2, "slots": 3},
                "proxy_pool": {"size": 2, "fastest_ms": 96, "stats": {"ok": 18, "fail": 1}},
            })
            return
        if self.path.startswith("/api/config"):
            self._json(cfg)
            return
        if self.path.startswith("/"):
            self._json({"ok": True, "hint": "stub api"})
            return
        self._json({"ok": False, "msg": "not found"}, 404)

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(n) if n else b"{}"
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
        except Exception:
            body = {}

        if self.path.startswith("/api/pause"):
            state["paused"] = True
            self._json({"ok": True, "paused": True, "running": state["running"], "msg": "监控已暂停"})
        elif self.path.startswith("/api/resume"):
            state["paused"] = False
            state["running"] = True
            self._json({"ok": True, "paused": False, "running": True, "msg": "监控已恢复"})
        elif self.path.startswith("/api/monitor/start"):
            state["running"] = True
            state["paused"] = False
            self._json({"ok": True, "running": True, "paused": False, "msg": "监控已启动"})
        elif self.path.startswith("/api/monitor/stop"):
            state["running"] = False
            state["paused"] = True
            self._json({"ok": True, "running": False, "paused": True, "msg": "监控已停止"})
        elif self.path.startswith("/api/config"):
            _merge(cfg, body if isinstance(body, dict) else {})
            self._json({
                "ok": True,
                "saved": True,
                "restart_required": True,
                "msg": "配置已保存到服务器（stub 内存生效）",
                "config": cfg,
            })
        elif self.path.startswith("/api/pay/"):
            self._json({"ok": True, "msg": "stub pay ok"})
        else:
            self._json({"ok": True, "msg": "stub " + self.path})

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    print("stub api on http://127.0.0.1:8770")
    HTTPServer(("127.0.0.1", 8770), H).serve_forever()
