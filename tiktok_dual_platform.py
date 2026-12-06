#!/usr/bin/env python3
"""
Unified 2-Platform Toolkit: KaloData + ChoCode TikTok App API
Combine macro market analytics (KaloData) with real-time TikTok App scraping,
affiliate commission lookup, reviews, and no-watermark MP4 video downloads (ChoCode).
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional, Union

from chocode_api import ChoCodeTikTokClient, extract_no_watermark_url, extract_shop_anchors
from kalodata_api import KaloDataClient

# Ready-to-use singleton instances (auto-load ~/.kalopilot/token and ~/.chocode/api_key)
kalo = KaloDataClient()
chocode = ChoCodeTikTokClient()


def enrich_product_with_chocode(
    product_id: Union[str, int],
    seller_id: Optional[Union[str, int]] = None,
    keyword: Optional[str] = None,
    video_count: int = 10,
    download_dir: Optional[Union[str, Path]] = None,
    max_downloads: int = 3,
) -> Dict[str, Any]:
    """
    Given a product_id discovered on KaloData, fetch real-time affiliate commission,
    SKUs, and top Creator Affiliate videos via ChoCode (and optionally download MP4s).
    """
    aff_info = chocode.get_product_affiliate_info(product_id=product_id, seller_id=seller_id)
    skus = chocode.get_product_skus(product_id=product_id, seller_id=seller_id)
    aff_videos = chocode.get_product_affiliate_videos(
        product_id=product_id,
        seller_id=seller_id,
        keyword=keyword,
        count=video_count,
    )

    downloaded: List[Dict[str, Any]] = []
    if download_dir:
        out_folder = Path(download_dir)
        out_folder.mkdir(parents=True, exist_ok=True)
        vid_list = (
            aff_videos.get("videos")
            or aff_videos.get("aweme_list")
            or aff_videos.get("data")
            or []
        )
        if isinstance(vid_list, list):
            for v in vid_list[:max_downloads]:
                aid = v.get("aweme_id") or v.get("id")
                if aid:
                    dl = chocode.download_video_no_watermark(
                        aid, out_folder / f"{product_id}_{aid}.mp4"
                    )
                    downloaded.append(dl)

    return {
        "product_id": str(product_id),
        "affiliate_info": aff_info,
        "skus": skus,
        "affiliate_videos": aff_videos,
        "downloaded_videos": downloaded,
        "chocode_quota_remaining": chocode.last_quota_remaining,
    }


__all__ = [
    "kalo",
    "chocode",
    "KaloDataClient",
    "ChoCodeTikTokClient",
    "enrich_product_with_chocode",
    "extract_shop_anchors",
    "extract_no_watermark_url",
]
