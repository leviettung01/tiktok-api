#!/usr/bin/env python3
"""
ChoCode TikTok App API Client for Python 3 (Module + CLI)
Docs: https://chocode.com.vn/api-docs?platform=tiktok-app
Gateway: https://tiktok-app.chocode.com.vn (145 endpoints + 2,963 DEX APIs)
Zero external dependencies — uses Python standard library (urllib.request).

Usage in Python code:
    from chocode_api import ChoCodeTikTokClient

    tt = ChoCodeTikTokClient()
    prof = tt.get_creator_profile("daumegym31")
    print(prof, "Quota left:", tt.last_quota_remaining)
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Union

DEFAULT_BASE_URL = "https://tiktok-app.chocode.com.vn"
CHOCODE_DIR = Path.home() / ".chocode"
DEFAULT_KEY_FILE = CHOCODE_DIR / "api_key"
OPENAPI_PATH = Path(__file__).resolve().parent / "schema" / "openapi.json"

_CACHED_SPEC: Optional[Dict[str, Any]] = None


def load_openapi_spec() -> Optional[Dict[str, Any]]:
    global _CACHED_SPEC
    if _CACHED_SPEC is not None:
        return _CACHED_SPEC
    if OPENAPI_PATH.exists():
        try:
            _CACHED_SPEC = json.loads(OPENAPI_PATH.read_text(encoding="utf-8"))
        except Exception:
            _CACHED_SPEC = None
    return _CACHED_SPEC


def load_api_key(custom_key: Optional[str] = None) -> str:
    key = (custom_key or os.environ.get("CHOCODE_API_KEY") or "").strip()
    if key:
        return key
    if not DEFAULT_KEY_FILE.exists():
        raise FileNotFoundError(
            f"ChoCode API key not found at {DEFAULT_KEY_FILE}. "
            "Set CHOCODE_API_KEY or call save_api_key()."
        )
    file_key = DEFAULT_KEY_FILE.read_text(encoding="utf-8").strip()
    if not file_key:
        raise ValueError(f"ChoCode API key file at {DEFAULT_KEY_FILE} is empty.")
    return file_key


def save_api_key(new_key: str) -> Path:
    clean = (new_key or "").strip()
    if not clean:
        raise ValueError("API key cannot be empty.")
    CHOCODE_DIR.mkdir(parents=True, exist_ok=True)
    DEFAULT_KEY_FILE.write_text(clean, encoding="utf-8")
    try:
        os.chmod(DEFAULT_KEY_FILE, 0o600)
    except OSError:
        pass
    return DEFAULT_KEY_FILE


def normalize_endpoint_path(endpoint: str) -> str:
    raw = (endpoint or "").strip()
    if not raw:
        raise ValueError("Endpoint cannot be empty.")
    if raw in ("/health", "health"):
        return "/health"
    if raw.startswith("/v1/"):
        return raw
    if raw.startswith("v1/"):
        return f"/{raw}"
    if raw.startswith("/"):
        return raw
    return f"/v1/tiktok/{raw}"


def detect_http_method(normalized_path: str, fallback: str = "GET") -> str:
    spec = load_openapi_spec()
    item = ((spec or {}).get("paths") or {}).get(normalized_path)
    if not item:
        return fallback
    if "get" in item and "post" not in item:
        return "GET"
    if "post" in item and "get" not in item:
        return "POST"
    return fallback


def extract_shop_anchors(aweme: Dict[str, Any]) -> List[Dict[str, Any]]:
    if not isinstance(aweme, dict):
        return []
    found: List[Dict[str, Any]] = []
    for anc in aweme.get("anchors") or []:
        if anc.get("type") == 35 and anc.get("extra"):
            try:
                items = json.loads(anc["extra"])
                for it in items:
                    ie = (
                        json.loads(it["extra"])
                        if isinstance(it.get("extra"), str)
                        else (it.get("extra") or {})
                    )
                    pid = str(ie.get("product_id") or "")
                    if not pid:
                        continue
                    found.append(
                        {
                            "product_id": pid,
                            "seller_id": str(ie["seller_id"]) if ie.get("seller_id") else None,
                            "title": (ie.get("title") or "").strip(),
                            "seo_url": ie.get("seo_url")
                            or f"https://shop.tiktok.com/vn/pdp/{pid}?source=anchor",
                            "web_url": f"https://www.tiktok.com/view/product/{pid}",
                            "cover_url": ie.get("cover_url"),
                            "sku_ids": [
                                str(s.get("sku_id"))
                                for s in (ie.get("skus") or [])
                                if s.get("sku_id")
                            ],
                            "categories": [
                                c.get("category_name")
                                for c in (ie.get("categories") or [])
                                if c.get("category_name")
                            ],
                        }
                    )
            except Exception:
                pass
    return found


def extract_no_watermark_url(video_resp: Dict[str, Any]) -> Optional[str]:
    if not isinstance(video_resp, dict):
        return None
    for key in ("no_watermark_url", "no_watermark_play_url", "play_url"):
        if video_resp.get(key):
            return str(video_resp[key])
    data = video_resp.get("data")
    if isinstance(data, dict):
        for key in ("no_watermark_url", "play_url"):
            if data.get(key):
                return str(data[key])
    urls = (
        (((video_resp.get("aweme_detail") or {}).get("video") or {}).get("play_addr") or {}).get(
            "url_list"
        )
        or (((video_resp.get("video") or {}).get("play_addr") or {}).get("url_list"))
        or []
    )
    return str(urls[0]) if urls else None


class ChoCodeTikTokClient:
    def __init__(
        self,
        api_key: Optional[str] = None,
        base_url: str = DEFAULT_BASE_URL,
        timeout: int = 45,
    ) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.last_quota_remaining: Optional[str] = None

    def get_api_key(self) -> str:
        return load_api_key(self.api_key)

    def call(
        self,
        endpoint: str,
        method: str = "AUTO",
        params: Optional[Dict[str, Any]] = None,
        body: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        norm_path = normalize_endpoint_path(endpoint)
        resolved_method = (method or "AUTO").upper()
        if resolved_method == "AUTO":
            resolved_method = detect_http_method(norm_path, "POST" if body else "GET")

        url = f"{self.base_url}{norm_path}"
        if params:
            clean_params = {
                k: str(v) for k, v in params.items() if v is not None and v != ""
            }
            if clean_params:
                url = f"{url}?{urllib.parse.urlencode(clean_params)}"

        headers = {
            "X-API-Key": self.get_api_key(),
            "User-Agent": "ChoCodeTikTokPythonSDK/1.0",
        }
        data_bytes: Optional[bytes] = None
        if resolved_method not in ("GET", "HEAD"):
            headers["Content-Type"] = "application/json; charset=utf-8"
            data_bytes = json.dumps(body or {}, ensure_ascii=False).encode("utf-8")

        req = urllib.request.Request(
            url, data=data_bytes, headers=headers, method=resolved_method
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                quota = resp.headers.get("x-quota-remaining")
                if quota is not None:
                    self.last_quota_remaining = quota
                raw_text = resp.read().decode("utf-8")
                return json.loads(raw_text)
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="replace")
            raise RuntimeError(
                f"ChoCode HTTP {e.code} on {norm_path}: {err_body[:500]}"
            ) from e

    # --- System & Auth ---
    def health(self) -> Dict[str, Any]:
        return self.call("/health", method="GET")

    def get_cookie_status(self) -> Dict[str, Any]:
        return self.call("get_cookie_status", method="GET")

    def set_cookie(self, cookie: str) -> Dict[str, Any]:
        return self.call("set_cookie", method="POST", body={"cookie": cookie})

    # --- Creator & User ---
    def get_creator_profile(self, username: str) -> Dict[str, Any]:
        return self.call(
            "get_creator_profile",
            method="GET",
            params={"username": username.lstrip("@")},
        )

    def get_creator_videos(
        self, username: str, limit: int = 20, since: Optional[int] = None
    ) -> Dict[str, Any]:
        return self.call(
            "get_creator_videos",
            method="GET",
            params={"username": username.lstrip("@"), "limit": limit, "since": since},
        )

    def get_creator_affiliate_profile(self, username: str) -> Dict[str, Any]:
        return self.call(
            "get_creator_affiliate_profile",
            method="GET",
            params={"username": username.lstrip("@")},
        )

    def get_creator_affiliate_products(
        self,
        creator_id: Optional[str] = None,
        sec_user_id: Optional[str] = None,
        count: int = 20,
    ) -> Dict[str, Any]:
        return self.call(
            "get_creator_affiliate_products",
            method="GET",
            params={"creator_id": creator_id, "sec_user_id": sec_user_id, "count": count},
        )

    def get_user_profile(
        self, user_id: Optional[str] = None, sec_user_id: Optional[str] = None
    ) -> Dict[str, Any]:
        return self.call(
            "get_user_profile",
            method="GET",
            params={"user_id": user_id, "sec_user_id": sec_user_id},
        )

    def get_user_posts(
        self,
        user_id: Optional[str] = None,
        sec_user_id: Optional[str] = None,
        count: int = 20,
        max_cursor: int = 0,
    ) -> Dict[str, Any]:
        return self.call(
            "get_user_posts",
            method="GET",
            params={
                "user_id": user_id,
                "sec_user_id": sec_user_id,
                "count": count,
                "max_cursor": max_cursor,
            },
        )

    # --- Video & No-Watermark Download ---
    def get_video_detail(self, aweme_id: Union[str, int]) -> Dict[str, Any]:
        return self.call("get_video_detail", method="GET", params={"aweme_id": aweme_id})

    def get_video_batch(
        self, aweme_ids: Union[str, Sequence[Union[str, int]]]
    ) -> Dict[str, Any]:
        ids_str = (
            aweme_ids
            if isinstance(aweme_ids, str)
            else ",".join(str(x) for x in aweme_ids)
        )
        return self.call("get_video_batch", method="GET", params={"aweme_ids": ids_str})

    def get_video_play_url(self, aweme_id: Union[str, int]) -> Dict[str, Any]:
        return self.call(
            "get_video_play_url", method="GET", params={"aweme_id": aweme_id}
        )

    def get_video_comments(
        self, aweme_id: Union[str, int], cursor: int = 0, count: int = 20
    ) -> Dict[str, Any]:
        return self.call(
            "get_video_comments",
            method="GET",
            params={"aweme_id": aweme_id, "cursor": cursor, "count": count},
        )

    def download_video_no_watermark(
        self, aweme_id: Union[str, int], output_path: Union[str, Path]
    ) -> Dict[str, Any]:
        info = self.get_video_play_url(aweme_id)
        play_url = extract_no_watermark_url(info)
        if not play_url:
            raise RuntimeError(f"Could not extract no_watermark_url for aweme_id={aweme_id}")

        req = urllib.request.Request(
            play_url,
            headers={"User-Agent": "Mozilla/5.0", "Referer": "https://www.tiktok.com/"},
        )
        out = Path(output_path).resolve()
        out.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(req, timeout=120) as r:
            content = r.read()
        out.write_bytes(content)
        return {
            "aweme_id": str(aweme_id),
            "no_watermark_url": play_url,
            "saved_to": str(out),
            "size_bytes": len(content),
            "size_mb": round(len(content) / (1024 * 1024), 2),
            "quota_remaining": self.last_quota_remaining,
        }

    # --- TikTok Shop Products, Affiliate & Reviews ---
    def get_product_detail(
        self,
        product_id: Union[str, int],
        seller_id: Optional[Union[str, int]] = None,
        aweme_id: Optional[Union[str, int]] = None,
        **extra: Any,
    ) -> Dict[str, Any]:
        body: Dict[str, Any] = {"product_id": str(product_id), **extra}
        if seller_id:
            body["seller_id"] = str(seller_id)
        if aweme_id:
            body["aweme_id"] = str(aweme_id)
        return self.call("get_product_detail", method="POST", body=body)

    def get_product_skus(
        self,
        product_id: Union[str, int],
        seller_id: Optional[Union[str, int]] = None,
        aweme_id: Optional[Union[str, int]] = None,
    ) -> Dict[str, Any]:
        return self.call(
            "get_product_skus",
            method="GET",
            params={"product_id": product_id, "seller_id": seller_id, "aweme_id": aweme_id},
        )

    def get_product_reviews(
        self,
        product_id: Union[str, int],
        seller_id: Optional[Union[str, int]] = None,
        page: int = 1,
        size: int = 20,
        **extra: Any,
    ) -> Dict[str, Any]:
        body: Dict[str, Any] = {"product_id": str(product_id), "page": page, "size": size, **extra}
        if seller_id:
            body["seller_id"] = str(seller_id)
        return self.call("get_product_reviews", method="POST", body=body)

    def get_product_affiliate_info(
        self,
        product_id: Union[str, int],
        seller_id: Optional[Union[str, int]] = None,
        aweme_id: Optional[Union[str, int]] = None,
    ) -> Dict[str, Any]:
        return self.call(
            "get_product_affiliate_info",
            method="GET",
            params={"product_id": product_id, "seller_id": seller_id, "aweme_id": aweme_id},
        )

    def get_product_affiliate_videos(
        self,
        product_id: Union[str, int],
        seller_id: Optional[Union[str, int]] = None,
        keyword: Optional[str] = None,
        count: int = 20,
    ) -> Dict[str, Any]:
        return self.call(
            "get_product_affiliate_videos",
            method="GET",
            params={
                "product_id": product_id,
                "seller_id": seller_id,
                "keyword": keyword,
                "count": count,
            },
        )

    def get_affiliate_share_link(
        self,
        product_id: Union[str, int],
        seller_id: Optional[Union[str, int]] = None,
        aweme_id: Optional[Union[str, int]] = None,
    ) -> Dict[str, Any]:
        return self.call(
            "get_affiliate_share_link",
            method="GET",
            params={"product_id": product_id, "seller_id": seller_id, "aweme_id": aweme_id},
        )

    def get_shop_products(
        self,
        seller_id: Union[str, int],
        creator_id: Optional[Union[str, int]] = None,
        keyword: Optional[str] = None,
        count: int = 20,
    ) -> Dict[str, Any]:
        return self.call(
            "get_shop_products",
            method="GET",
            params={
                "seller_id": seller_id,
                "creator_id": creator_id,
                "keyword": keyword,
                "count": count,
            },
        )

    def get_shop_homepage(self, seller_id: Union[str, int], **extra: Any) -> Dict[str, Any]:
        return self.call(
            "get_shop_homepage",
            method="POST",
            body={"seller_id": str(seller_id), **extra},
        )

    # --- Search ---
    def search_shop_products(self, keyword: str, count: int = 20) -> Dict[str, Any]:
        return self.call(
            "search_shop_products", method="GET", params={"keyword": keyword, "count": count}
        )

    def search_affiliate_products(
        self, keyword: str, count: int = 20, **extra: Any
    ) -> Dict[str, Any]:
        return self.call(
            "search_affiliate_products",
            method="POST",
            body={"keyword": keyword, "count": count, **extra},
        )

    def search_affiliate_videos(self, keyword: str, count: int = 20) -> Dict[str, Any]:
        return self.call(
            "search_affiliate_videos",
            method="GET",
            params={"keyword": keyword, "count": count},
        )

    def search_affiliate_creators(
        self, keyword: str, count: int = 20, **extra: Any
    ) -> Dict[str, Any]:
        return self.call(
            "search_affiliate_creators",
            method="POST",
            body={"keyword": keyword, "count": count, **extra},
        )

    def search_videos(
        self, keyword: str, count: int = 20, offset: int = 0, sort_type: int = 0
    ) -> Dict[str, Any]:
        return self.call(
            "search_videos",
            method="GET",
            params={"keyword": keyword, "count": count, "offset": offset, "sort_type": sort_type},
        )

    def search_general(
        self,
        keyword: str,
        count: int = 20,
        offset: int = 0,
        sort_type: int = 0,
        publish_time: int = 0,
    ) -> Dict[str, Any]:
        return self.call(
            "search_general",
            method="GET",
            params={
                "keyword": keyword,
                "count": count,
                "offset": offset,
                "sort_type": sort_type,
                "publish_time": publish_time,
            },
        )

    # --- Live & DEX ---
    def resolve_live_room(self, target: str) -> Dict[str, Any]:
        return self.call("resolve_live_room", method="GET", params={"target": target})

    def get_live_room_info(self, target: str) -> Dict[str, Any]:
        return self.call("get_live_room_info", method="GET", params={"target": target})

    def search_dex_catalog(self, q: str, limit: int = 30) -> Dict[str, Any]:
        return self.call("search_dex_catalog", method="GET", params={"q": q, "limit": limit})


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8")

    args = sys.argv[1:]
    if not args:
        print(
            "Usage:\n"
            "  python chocode_client.py status\n"
            "  python chocode_client.py creator <username>\n"
            "  python chocode_client.py video <aweme_id>\n"
            "  python chocode_client.py download <aweme_id> [out.mp4]\n"
            "  python chocode_client.py call <endpoint> [json_params]",
            file=sys.stderr,
        )
        sys.exit(1)

    cmd = args[0]
    arg1 = args[1] if len(args) > 1 else ""
    arg2 = args[2] if len(args) > 2 else None
    client = ChoCodeTikTokClient()

    if cmd == "status":
        key = load_api_key()
        h = client.health()
        print(
            json.dumps(
                {
                    "configured": True,
                    "key_preview": f"{key[:10]}...{key[-6:]}",
                    "health": h,
                    "quota_remaining": client.last_quota_remaining,
                },
                ensure_ascii=False,
                indent=2,
            )
        )
    elif cmd == "creator":
        out = client.get_creator_profile(arg1)
        print(json.dumps({"data": out, "quota_remaining": client.last_quota_remaining}, ensure_ascii=False, indent=2))
    elif cmd == "video":
        out = client.get_video_play_url(arg1)
        print(json.dumps({"data": out, "quota_remaining": client.last_quota_remaining}, ensure_ascii=False, indent=2))
    elif cmd == "download":
        out = client.download_video_no_watermark(arg1, arg2 or f"./{arg1}.mp4")
        print(json.dumps(out, ensure_ascii=False, indent=2))
    elif cmd == "call":
        p = json.loads(arg2) if arg2 else None
        out = client.call(arg1, method="AUTO", params=p, body=p)
        print(json.dumps({"data": out, "quota_remaining": client.last_quota_remaining}, ensure_ascii=False, indent=2))
    else:
        raise SystemExit(f"Unknown command: {cmd}")


if __name__ == "__main__":
    main()
