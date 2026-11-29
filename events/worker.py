#!/usr/bin/env python3
"""Persistent embedded ClickHouse (chDB) worker speaking JSONL over stdin/stdout."""
import json
import os
import signal
import sys
import time
from datetime import datetime, timezone
from chdb import session as chs

SCHEMA_DB = "CREATE DATABASE IF NOT EXISTS paper_tales"
SCHEMA_TABLE = """
CREATE TABLE IF NOT EXISTS paper_tales.events (
  ts      DateTime64(3) DEFAULT now64(3),
  session String,
  book    String,
  kind    LowCardinality(String),
  asset   String,
  part    String,
  value   String,
  ms      UInt32
) ENGINE = MergeTree()
ORDER BY (kind, ts)
""".strip()


def norm_ts(raw):
    try:
        if isinstance(raw, (int, float)) and raw > 0 and raw < 1e14:
            sec = raw / 1000.0 if raw > 1e11 else float(raw)
            dt = datetime.fromtimestamp(sec, tz=timezone.utc)
            return dt.strftime("%Y-%m-%d %H:%M:%S.") + f"{dt.microsecond // 1000:03d}"
        if isinstance(raw, str) and raw.strip():
            s = raw.strip().replace("Z", "+00:00")
            dt = datetime.fromisoformat(s)
            if dt.tzinfo is not None:
                dt = dt.astimezone(timezone.utc)
            return dt.strftime("%Y-%m-%d %H:%M:%S.") + f"{dt.microsecond // 1000:03d}"
    except (ValueError, OverflowError, OSError):
        pass
    dt = datetime.now(timezone.utc)
    return dt.strftime("%Y-%m-%d %H:%M:%S.") + f"{dt.microsecond // 1000:03d}"


def clean_row(r):
    ms_val = r.get("ms", 0)
    try:
        ms_int = max(0, min(int(round(float(ms_val))), 4_294_967_295))
    except (TypeError, ValueError):
        ms_int = 0
    return {
        "ts": norm_ts(r.get("ts")),
        "session": str(r.get("session") or "")[:64],
        "book": str(r.get("book") or "")[:64],
        "kind": str(r.get("kind") or "unknown")[:32],
        "asset": str(r.get("asset") or "")[:64],
        "part": str(r.get("part") or "")[:128],
        "value": str(r.get("value") or "")[:512],
        "ms": ms_int,
    }


def write_msg(obj):
    sys.stdout.write(json.dumps(obj, separators=(",", ":")) + "\n")
    sys.stdout.flush()


def main():
    data_dir = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "data")
    os.makedirs(data_dir, exist_ok=True)
    sess = chs.Session(data_dir)

    def shutdown(*_):
        try:
            sess.close()
        except Exception:
            pass
        sys.exit(0)

    signal.signal(signal.SIGTERM, shutdown)
    signal.signal(signal.SIGINT, shutdown)

    sess.query(SCHEMA_DB)
    sess.query(SCHEMA_TABLE)
    version = sess.query("SELECT version()", "TabSeparated").bytes().decode("utf-8").strip()
    write_msg({"ready": True, "version": version, "data_dir": data_dir})

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req_id = None
        try:
            msg = json.loads(line)
            req_id = msg.get("id")
            op = msg.get("op")
            if op == "ping":
                write_msg({"id": req_id, "ok": True, "version": version})
            elif op == "insert":
                rows = msg.get("rows") or []
                cleaned = [clean_row(r) for r in rows if isinstance(r, dict) and r.get("kind")]
                if cleaned:
                    payload = "\n".join(json.dumps(r, ensure_ascii=False) for r in cleaned)
                    sess.query("INSERT INTO paper_tales.events FORMAT JSONEachRow\n" + payload)
                write_msg({"id": req_id, "ok": True, "inserted": len(cleaned)})
            elif op == "query":
                sql = str(msg.get("sql") or "").strip()
                t0 = time.perf_counter()
                raw = sess.query(sql, "JSON").bytes().decode("utf-8")
                elapsed_ms = round((time.perf_counter() - t0) * 1000, 2)
                parsed = json.loads(raw) if raw.strip() else {"meta": [], "data": []}
                write_msg({
                    "id": req_id,
                    "ok": True,
                    "columns": [c["name"] for c in parsed.get("meta", [])],
                    "types": [c["type"] for c in parsed.get("meta", [])],
                    "rows": parsed.get("data", []),
                    "elapsed_ms": elapsed_ms,
                })
            else:
                write_msg({"id": req_id, "ok": False, "error": f"unknown op: {op}"})
        except Exception as exc:
            write_msg({"id": req_id, "ok": False, "error": str(exc)})

    try:
        sess.close()
    except Exception:
        pass


if __name__ == "__main__":
    main()
