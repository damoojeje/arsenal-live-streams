#!/usr/bin/env python3
"""
Periodic watchdog for the Lolli resolver.

Run by a systemd timer (every ~20 min). Calls /api/selftest, records the result,
and ALERTS when something is broken/degraded that the built-in self-healing
(mirror failover, parser fallback, multi-candidate resolve) could not fix.

What "fixes" automatically (no action needed):
  - TotalSportek mirror down      -> catalog.py fails over to the next mirror
  - CDN / watch-domain rotation   -> the headless browser re-discovers them each resolve
  - one match's servers dead       -> resolver tries the next; monitor needs 2+ to flag

What this alerts on (needs a human selector tweak — the report says exactly what):
  - catalog HTML markup changed (sections/links)
  - embed-player / ad-gate flow changed (2+ live matches with a real player fail)
  - all mirrors down / CDN hard-blocks segments

Alert channel: set RESOLVER_ALERT_WEBHOOK to an ntfy topic URL (or any webhook that
accepts a text body) — e.g. https://ntfy.sh/lolli-alerts. Optional; always logs + writes
last-status.json regardless.
"""
import os
import sys
import json
import time
import urllib.request

SELFTEST_URL = os.getenv("RESOLVER_SELFTEST_URL", "http://127.0.0.1:3006/api/selftest")
WEBHOOK = os.getenv("RESOLVER_ALERT_WEBHOOK", "").strip()
STATUS_FILE = os.path.join(os.path.dirname(__file__), "last-status.json")
LOG_FILE = os.path.join(os.path.dirname(__file__), "watchdog.log")
TIMEOUT = int(os.getenv("RESOLVER_SELFTEST_TIMEOUT", "200"))


def log(line: str):
    stamp = time.strftime("%Y-%m-%d %H:%M:%S")
    msg = f"{stamp} {line}"
    print(msg)
    try:
        with open(LOG_FILE, "a") as f:
            f.write(msg + "\n")
    except OSError:
        pass


def alert(title: str, body: str):
    if not WEBHOOK:
        log("ALERT (no webhook configured): " + title)
        return
    try:
        req = urllib.request.Request(
            WEBHOOK, data=body.encode(),
            headers={"Title": title, "Priority": "high", "Tags": "warning,soccer",
                     "Content-Type": "text/plain"})
        urllib.request.urlopen(req, timeout=15)
        log("alert sent: " + title)
    except Exception as e:
        log(f"alert send failed: {e}")


def main():
    try:
        with urllib.request.urlopen(SELFTEST_URL, timeout=TIMEOUT) as r:
            report = json.loads(r.read().decode())
            http = r.status
    except urllib.error.HTTPError as e:
        # 503 from selftest still carries the report body
        try:
            report = json.loads(e.read().decode())
            http = e.code
        except Exception:
            report = None
            http = e.code
    except Exception as e:
        log(f"DOWN: resolver unreachable at {SELFTEST_URL}: {e}")
        alert("Lolli resolver DOWN", f"Service unreachable: {e}")
        # write a minimal status so the UI can show it
        try:
            with open(STATUS_FILE, "w") as f:
                json.dump({"overall": "broken", "healthy": False, "ts": time.time(),
                           "checks": [{"name": "service", "status": "broken",
                                       "detail": f"unreachable: {e}"}]}, f)
        except OSError:
            pass
        return 0

    if report is None:
        log(f"selftest returned HTTP {http} with no parseable body")
        return 0

    try:
        with open(STATUS_FILE, "w") as f:
            json.dump(report, f, indent=2)
    except OSError:
        pass

    overall = report.get("overall", "?")
    bad = [c for c in report.get("checks", []) if c["status"] in ("broken", "degraded")]
    summary = " | ".join(f"{c['name']}={c['status']}" for c in report.get("checks", []))
    log(f"selftest overall={overall} http={http} :: {summary}")

    if bad:
        lines = [f"Lolli resolver health: {overall.upper()}", ""]
        for c in bad:
            lines.append(f"• [{c['status'].upper()}] {c['name']}: {c['detail']}")
            if c.get("fix"):
                lines.append(f"    fix: {c['fix']}")
        # Only page hard on BROKEN; degraded is informational (still serving).
        if overall == "broken":
            alert("⚠️ Lolli resolver needs a fix", "\n".join(lines))
        else:
            log("DEGRADED (auto-healed, still serving): " + summary)
    return 0


if __name__ == "__main__":
    sys.exit(main())
