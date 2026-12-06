# ChoCode TikTok App API & MCP Server (`chocode_api`)

Tích hợp đầy đủ **145 endpoint** của cổng **ChoCode TikTok App API** (`https://tiktok-app.chocode.com.vn` — tài liệu: https://chocode.com.vn/api-docs?platform=tiktok-app), dùng chung khóa `X-API-Key` lưu tại `~/.chocode/api_key` (hoặc biến môi trường `CHOCODE_API_KEY`).

## 1. Gọi từ Code Python

```python
from chocode_api import ChoCodeTikTokClient

tt = ChoCodeTikTokClient()

# 1) Hồ sơ & video mới nhất của Creator (kèm giỏ hàng TikTok Shop)
prof = tt.get_creator_profile("daumegym31")
vids = tt.get_creator_videos("daumegym31", limit=20)

# 2) Tải video MP4 gốc KHÔNG LOGO về ổ cứng
dl = tt.download_video_no_watermark("7714567240179272981", "./downloads/sample.mp4")
print("Đã tải:", dl["saved_to"], dl["size_mb"], "MB | Quota còn:", tt.last_quota_remaining)

# 3) Chi tiết sản phẩm TikTok Shop, SKU, hoa hồng Affiliate & đánh giá thực tế
aff = tt.get_product_affiliate_info("1732173344297682359")
reviews = tt.get_product_reviews("1732173344297682359", page=1, size=20)

# 4) Gọi BẤT KỲ endpoint nào trong 145 endpoint (tự động nhận diện GET/POST từ OpenAPI)
hot = tt.call("get_trending_searches")
```

## 2. Kết hợp song song 2 nền tảng (KaloData + ChoCode) trong Python

```python
from tiktok_dual_platform import kalo, chocode, enrich_product_with_chocode

# Bước 1: Dùng KaloData lọc sản phẩm tiềm năng trong 7 ngày
report = kalo.ask(
    "Trong ngành Sức khỏe > Thực phẩm bổ sung tại VN 7 ngày qua, tìm sản phẩm đơn/video > 3, đơn < 5000",
    trial_mode=True,
)
print(report["markdown"])

# Bước 2: Dùng ChoCode lấy sâu SKU, hoa hồng, video gắn giỏ & tải MP4 không logo
detail = enrich_product_with_chocode(
    product_id="1732173344297682359",
    keyword="Creatine NutraBio",
    download_dir="./downloads",
    max_downloads=3,
)
```

## 3. Gọi từ Code Node.js (ES Module)

```javascript
import { ChoCodeTikTokClient } from './chocode_api/chocode_client.mjs';

const tt = new ChoCodeTikTokClient();
const prof = await tt.getCreatorProfile('daumegym31');
const dl = await tt.downloadVideoNoWatermark('7714567240179272981', './downloads/video.mp4');
console.log(dl);
```

## 4. Các công cụ MCP (`chocode`)
- `chocode_creator`: Hồ sơ Creator, video mới nhất gắn giỏ, hoặc thống kê GMV Affiliate theo `@username`.
- `chocode_video`: Chi tiết video, tra cứu hàng loạt `aweme_ids`, bình luận, hoặc **tải thẳng file `.mp4` không logo về máy**.
- `chocode_shop_product`: PDP sản phẩm, SKU, đánh giá khách hàng, hoa hồng Affiliate, link chia sẻ & video KOL gắn giỏ theo `product_id`.
- `chocode_search`: Tìm kiếm sản phẩm Shop, sản phẩm Affiliate, video gắn giỏ, KOL Affiliate, phòng Live.
- `chocode_call_api`: Gọi trực tiếp bất kỳ endpoint nào trong **145 endpoint** (tự động chọn `GET`/`POST`).
- `chocode_list_endpoints`: Tra cứu offline toàn bộ 145 endpoint & schema tham số (không tốn quota).
- `chocode_key_status`: Kiểm tra `/health`, số dư `quota_remaining`, hoặc đổi `X-API-Key` mới.
