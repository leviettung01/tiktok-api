#!/usr/bin/env python3
"""
KaloData (KaloPilot) API Client for Python 3 (Module + CLI)
Zero external dependencies — uses Python standard library (urllib.request).

Usage in Python code:
    from kalodata_api.kalodata_client import KaloDataClient

    client = KaloDataClient()
    res = client.ask("Top sản phẩm ngành Sức khỏe tại Việt Nam 7 ngày qua?", trial_mode=True)
    print(res["markdown"])
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Callable, Dict, Optional

DEFAULT_BASE_URL = "https://www.kalodata.com/api/pilot/skill/ext/v1"
PILOT_DIR = Path.home() / ".kalopilot"
DEFAULT_TOKEN_FILE = PILOT_DIR / "token"
DEFAULT_TASK_FILE = PILOT_DIR / "task_id"

TRIAL_PRIVILEGE_NOTE = (
    "\n\n[Lưu ý giới hạn đặc quyền gói hiện tại: khi gọi bất kỳ công cụ nào "
    "(Product Rankings, Video Rankings, Shop Rankings...), chỉ truyền tối đa 1 danh mục "
    "(1 category_id duy nhất) và đặt số lượng trả về tối đa 10 dòng/sản phẩm/video "
    "(limit <= 10 / page_size <= 10) cho mỗi lần gọi công cụ.]"
)

TRIAL_RETRY_PROMPT = (
    "Tiếp tục với các đặc quyền hiện tại của gói tài khoản: khi gọi bất kỳ công cụ nào "
    "(Product Rankings, Video Rankings, Shop Rankings, Creator Rankings...), BẮT BUỘC chỉ "
    "truyền tối đa 1 danh mục duy nhất (1 category_id) và đặt giới hạn kết quả mỗi lần gọi "
    "tối đa 10 mục (limit <= 10 / page_size <= 10). Nếu đã lấy đủ dữ liệu sản phẩm ở các "
    "bước trước thì không gọi vượt quota video nữa mà hãy tổng hợp và xuất ngay báo cáo "
    "kết quả cuối cùng theo đúng yêu cầu ban đầu."
)


def load_token(custom_token: Optional[str] = None) -> str:
    tok = (custom_token or os.environ.get("KALODATA_TOKEN") or "").strip()
    if tok:
        return tok
    if not DEFAULT_TOKEN_FILE.exists():
        raise FileNotFoundError(
            f"KaloData token not found at {DEFAULT_TOKEN_FILE}. "
            "Set KALODATA_TOKEN or call save_token()."
        )
    file_tok = DEFAULT_TOKEN_FILE.read_text(encoding="utf-8").strip()
    if not file_tok:
        raise ValueError(f"KaloData token file at {DEFAULT_TOKEN_FILE} is empty.")
    return file_tok


def save_token(new_token: str) -> Path:
    clean = (new_token or "").strip()
    if not clean:
        raise ValueError("Token cannot be empty.")
    PILOT_DIR.mkdir(parents=True, exist_ok=True)
    DEFAULT_TOKEN_FILE.write_text(clean, encoding="utf-8")
    try:
        os.chmod(DEFAULT_TOKEN_FILE, 0o600)
    except OSError:
        pass
    return DEFAULT_TOKEN_FILE


def load_last_task_id() -> Optional[str]:
    if not DEFAULT_TASK_FILE.exists():
        return None
    val = DEFAULT_TASK_FILE.read_text(encoding="utf-8").strip()
    return val or None


def save_last_task_id(task_id: str) -> None:
    if not task_id:
        return
    PILOT_DIR.mkdir(parents=True, exist_ok=True)
    DEFAULT_TASK_FILE.write_text(task_id.strip(), encoding="utf-8")


def format_result_markdown(result: Dict[str, Any]) -> str:
    status = result.get("status")
    if status == "error":
        err = result.get("error") or {}
        code = f"[{err.get('code')}] " if err.get("code") else ""
        msg = err.get("message") or "Unknown error"
        return f"ERROR: {code}{msg}"
    if status != "completed":
        return f"Status: {status} (task_id: {result.get('task_id')})"

    parts = []
    if result.get("text"):
        parts.append(str(result["text"]).strip())
    if result.get("report"):
        parts.append(str(result["report"]).strip())
    if result.get("report_url"):
        parts.append(f"Xem báo cáo đầy đủ: {result['report_url']}")

    meta = [f"task_id: {result.get('task_id')}"]
    if result.get("credits_consumed") is not None:
        meta.append(f"credits_consumed: {result['credits_consumed']}")
    parts.append(f"\n---\n*({' | '.join(meta)})*")
    return "\n\n".join(parts)


class KaloDataClient:
    def __init__(
        self,
        token: Optional[str] = None,
        base_url: str = DEFAULT_BASE_URL,
        timeout: int = 30,
    ) -> None:
        self.token = token
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    def get_token(self) -> str:
        return load_token(self.token)

    def submit_query(
        self,
        query: str,
        task_id: Optional[str] = None,
        trial_mode: bool = False,
    ) -> Dict[str, Any]:
        if not query or not query.strip():
            raise ValueError("Query must be a non-empty string.")
        token = self.get_token()
        final_query = query.strip()
        if trial_mode and "limit <= 10" not in final_query:
            final_query += TRIAL_PRIVILEGE_NOTE

        payload: Dict[str, Any] = {"query": final_query}
        if task_id:
            payload["task_id"] = task_id.strip()

        data_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(
            f"{self.base_url}/chat/async/submit",
            data=data_bytes,
            headers={
                "Content-Type": "application/json; charset=utf-8",
                "Authorization": f"Bearer {token}",
                "User-Agent": "kalodata-python-client/1.0",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            body = json.loads(resp.read().decode("utf-8"))

        new_task_id = (body.get("data") or {}).get("task_id")
        if not body.get("success") or not new_task_id:
            raise RuntimeError(f"KaloData submit rejected: {body.get('message') or body}")

        save_last_task_id(new_task_id)
        return {
            "task_id": new_task_id,
            "status": (body.get("data") or {}).get("status", "submitted"),
            "raw": body,
        }

    def get_result(self, task_id: Optional[str] = None) -> Dict[str, Any]:
        resolved_id = (task_id or load_last_task_id() or "").strip()
        if not resolved_id:
            raise ValueError("No task_id provided and no saved task_id found.")
        token = self.get_token()
        qs = urllib.parse.urlencode({"task_id": resolved_id})
        req = urllib.request.Request(
            f"{self.base_url}/chat/async/result?{qs}",
            headers={
                "Authorization": f"Bearer {token}",
                "User-Agent": "kalodata-python-client/1.0",
            },
            method="GET",
        )
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            body = json.loads(resp.read().decode("utf-8"))

        if not body.get("success") and not body.get("data"):
            raise RuntimeError(f"KaloData result check failed: {body.get('message') or body}")

        d = body.get("data") or {}
        return {
            "task_id": d.get("task_id") or resolved_id,
            "status": d.get("status") or "unknown",
            "message_id": d.get("message_id"),
            "text": d.get("text"),
            "report": d.get("report"),
            "report_url": d.get("report_url"),
            "credits_consumed": d.get("credits_consumed"),
            "token_usage": d.get("token_usage"),
            "error": d.get("error"),
            "raw": body,
        }

    def wait_for_result(
        self,
        task_id: str,
        initial_delay_sec: float = 10.0,
        poll_interval_sec: float = 10.0,
        max_wait_sec: float = 180.0,
        on_progress: Optional[Callable[[Dict[str, Any]], None]] = None,
    ) -> Dict[str, Any]:
        start = time.monotonic()
        if initial_delay_sec > 0:
            time.sleep(min(initial_delay_sec, max_wait_sec))

        while True:
            res = self.get_result(task_id)
            if on_progress:
                on_progress(res)
            if res["status"] not in ("running", "submitted"):
                return res
            if time.monotonic() - start >= max_wait_sec:
                return res
            time.sleep(poll_interval_sec)

    def ask(
        self,
        query: str,
        task_id: Optional[str] = None,
        trial_mode: bool = False,
        auto_fallback_trial: bool = True,
        initial_delay_sec: float = 12.0,
        poll_interval_sec: float = 10.0,
        max_wait_sec: float = 240.0,
        on_progress: Optional[Callable[[Dict[str, Any]], None]] = None,
    ) -> Dict[str, Any]:
        deadline = time.monotonic() + max_wait_sec
        sub = self.submit_query(query, task_id=task_id, trial_mode=trial_mode)
        active_task_id = sub["task_id"]
        fallback_attempts = 0

        while True:
            remaining = max(5.0, deadline - time.monotonic())
            res = self.wait_for_result(
                active_task_id,
                initial_delay_sec=initial_delay_sec,
                poll_interval_sec=poll_interval_sec,
                max_wait_sec=remaining,
                on_progress=on_progress,
            )

            err_code = (res.get("error") or {}).get("code")
            if (
                res["status"] == "error"
                and err_code == "MEMBERSHIP_REQUIRED"
                and auto_fallback_trial
                and fallback_attempts < 2
                and time.monotonic() + 15.0 < deadline
            ):
                fallback_attempts += 1
                retry_sub = self.submit_query(
                    TRIAL_RETRY_PROMPT, task_id=active_task_id, trial_mode=False
                )
                active_task_id = retry_sub["task_id"]
                continue

            res["markdown"] = format_result_markdown(res)
            return res


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8")

    args = sys.argv[1:]
    if not args:
        print(
            "Usage:\n"
            '  python kalodata_client.py ask "<question>" [task_id]\n'
            '  python kalodata_client.py submit "<question>" [task_id]\n'
            "  python kalodata_client.py result [task_id]\n"
            "  python kalodata_client.py status",
            file=sys.stderr,
        )
        sys.exit(1)

    cmd = args[0]
    arg1 = args[1] if len(args) > 1 else None
    arg2 = args[2] if len(args) > 2 else None
    client = KaloDataClient()

    if cmd == "submit":
        out = client.submit_query(arg1 or "", task_id=arg2)
        print(json.dumps(out, ensure_ascii=False, indent=2))
    elif cmd == "result":
        out = client.get_result(arg1)
        print(json.dumps(out, ensure_ascii=False, indent=2))
    elif cmd == "ask":
        out = client.ask(
            arg1 or "",
            task_id=arg2,
            trial_mode=os.environ.get("KALODATA_TRIAL") == "1",
        )
        print(out["markdown"])
    elif cmd == "status":
        tok = load_token()
        print(
            json.dumps(
                {
                    "configured": True,
                    "token_preview": f"{tok[:6]}...{tok[-6:]}",
                    "token_length": len(tok),
                    "last_task_id": load_last_task_id(),
                },
                ensure_ascii=False,
            )
        )
    else:
        raise SystemExit(f"Unknown command: {cmd}")


if __name__ == "__main__":
    main()
