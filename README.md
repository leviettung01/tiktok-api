# TikTok & TikTok Shop Dual-Platform API Toolkit (`KaloData` + `ChoCode`)

Bộ công cụ hợp nhất **Zero-Dependency** (chạy bằng **Node.js >= 18** và **Python >= 3.8** mặc định, không cần `npm install` hay `pip install`) kết hợp song song **2 nền tảng dữ liệu TikTok & TikTok Shop**, đi kèm **2 Local MCP Servers** và **Agent Skill (`research-san-pham-tiktok-api`)** dùng cho Google Antigravity, Claude Code, Cursor:

1. **KaloData (`kalodata_api` — KaloPilot AI)**: Phân tích thị trường vĩ mô, lọc sản phẩm thắng (winning products) theo ngành hàng & phân khúc giá, doanh số/lượt bán 7 ngày (`last7Day`) & 30 ngày (`last30Day`), tỷ lệ chuyển đổi `Đơn hàng / Video gắn giỏ`, chỉ số chạy quảng cáo (`ads_roas`) và bóc tách kịch bản video từng khung hình. Hỗ trợ sẵn cơ chế `trial_mode` tương thích hoàn toàn với tài khoản Dùng thử (Trial).
2. **ChoCode TikTok App API (`chocode_api` — 145 Endpoints)**: Truy xuất dữ liệu thời gian thực trực tiếp từ TikTok Mobile App (`X-Argus`, `X-Gorgon`, `X-Ladon`, `TicketGuard`): chi tiết PDP sản phẩm, biến thể & giá từng SKU, tỷ lệ hoa hồng Affiliate thực tế, toàn bộ đánh giá khách mua kèm ảnh, quét kênh/video gắn giỏ của KOL/Creator, phòng Livestream và **tải trực tiếp file video `.mp4` gốc không logo (No Watermark)** về ổ cứng.

---

## 1. Cài đặt 1 lệnh trên máy mới (Windows / macOS / Linux)

Yêu cầu: Đã cài **Node.js >= 18** (và **Python >= 3.8** nếu muốn chạy script Python).

```bash
git clone https://github.com/leviettung01/tiktok-api.git
cd tiktok-api
node setup.mjs
```

Hoặc nạp thẳng cả 2 khóa ngay trên 1 dòng lệnh (không cần nhập tay):

```bash
node setup.mjs --kalodata-token "MÃ_HEX_64_KÝ_TỰ_KALODATA" --chocode-key "tk_live_MÃ_API_CHOCODE"
```

### `node setup.mjs` tự động thiết lập những gì?
- Lưu khóa bảo mật vào thư mục người dùng trên máy mới (tuyệt đối không lưu khóa vào Git):
  - **KaloData Bearer Token**: `~/.kalopilot/token` (hoặc biến môi trường `KALODATA_TOKEN`)
  - **ChoCode API Key**: `~/.chocode/api_key` (hoặc biến môi trường `CHOCODE_API_KEY`)
- Tự động đăng ký **2 Global MCP Servers (`kalodata` & `chocode`)** vào `~/.gemini/config/mcp_config.json` của Antigravity.
- Tự động cài đặt **Global Skill (`research-san-pham-tiktok-api`)** vào `~/.gemini/config/skills/research-san-pham-tiktok-api` để bạn mở bất kỳ thư mục nào trên máy mới cũng gọi được ngay.
- Đi kèm sẵn file [`.mcp.json`](./.mcp.json) đường dẫn tương đối cho Claude Code / Cursor.

---

## 2. Cách lấy & đổi nóng Khóa xác thực (Token / API Key)

### A. Mã KaloData Bearer Token (64 ký tự hex)
1. Đăng nhập tài khoản trên `https://www.kalodata.com`, mở cửa sổ **Kalopilot** (`?pilot_window_open=open`).
2. Bấm nút **Cài đặt Agent Skill** ở góc dưới bên trái thanh bên của Kalopilot.
3. Copy chuỗi **mã hex 64 ký tự** (dạng `71c8cfb5...ddb5d115`).
   - **Lưu ý hiệu lực**: Đây là Opaque API Token lưu phía server Kalodata (đóng trình duyệt hoặc tắt tab Ẩn danh mã vẫn hoạt động bình thường). Với tài khoản **Dùng thử (Trial)**, mỗi nick có sẵn ~15 điểm `✨` (dùng trong 7 ngày). Khi hết điểm `✨`, bạn chỉ cần lấy mã 64 ký tự từ tài khoản mới và đổi nóng theo 1 trong 2 cách:
     - **Trong khung chat AI**: Nhắn *"Cập nhật token Kalodata mới: `<mã_64_ký_tự>`"* (AI sẽ tự gọi tool `kalodata_token_status`).
     - **Qua dòng lệnh**: `node setup.mjs --kalodata-token "<mã_64_ký_tự>" -y`

### B. Mã ChoCode `X-API-Key`
1. Lấy khóa API (`tk_live_...`) tại `https://chocode.com.vn` (tài liệu 145 endpoints: `https://chocode.com.vn/api-docs?platform=tiktok-app`).
2. Đổi khóa hoặc kiểm tra số lượt gọi còn lại (`x-quota-remaining`):
   - **Trong khung chat AI**: Nhắn *"Kiểm tra quota ChoCode"* hoặc *"Đổi ChoCode API key sang `<key_mới>`"* (tool `chocode_key_status`).
   - **Qua dòng lệnh**:
     ```bash
     node ./chocode_api/chocode_client.mjs status
     ```

---

## 3. Ba cách sử dụng thực chiến

### Cách 1 — Chat trực tiếp với AI Agent (Antigravity / Claude Code / Cursor)
Sau khi chạy `node setup.mjs` (khởi động lại cửa sổ IDE lần đầu để nhận MCP), bạn chỉ cần ra lệnh bằng tiếng Việt tự nhiên:

- **Lọc sản phẩm ngách mới chớm thắng (KaloData + ChoCode)**:
  > *"Dùng KaloData tìm trong ngành Sức khỏe > Thực phẩm bổ sung tại Việt Nam 7 ngày qua các sản phẩm có lượt bán < 5000, tỷ lệ đơn/video > 3. Sau đó dùng ChoCode kiểm tra giá từng SKU, % hoa hồng Affiliate thực tế và tải 3 video gắn giỏ nhiều view nhất không logo về thư mục `./downloads`."*
- **Soi sâu 1 kênh Creator / KOL bất kỳ (ChoCode)**:
  > *"Quét kênh TikTok `@daumegym31`, liệt kê 10 video gắn giỏ hàng mới nhất và tải file MP4 gốc không logo."*
- **Đọc đánh giá thật của người mua để tìm nỗi đau làm kịch bản video (ChoCode)**:
  > *"Lấy 40 đánh giá khách mua của sản phẩm `1732173344297682359` qua ChoCode, tổng hợp khen/chê theo từng phân loại SKU."*

#### Danh sách 11 MCP Tools được nạp tự động:
| MCP Server | Tên Tool | Chức năng chính |
|---|---|---|
| **`kalodata`** | `kalodata_ask` | Hỏi phân tích thị trường/sản phẩm/shop/video bằng tiếng Việt & chờ báo cáo Markdown hoàn chỉnh (mặc định bật `trial_mode=true`: `1 category_id`, `limit <= 10` để không bị lỗi `MEMBERSHIP_REQUIRED` trên gói Trial). |
| **`kalodata`** | `kalodata_submit` | Gửi câu hỏi bất đồng bộ, nhận ngay `task_id`. |
| **`kalodata`** | `kalodata_get_result` | Lấy hoặc chờ kết quả từ `task_id` (hỗ trợ hỏi nối tiếp multi-turn giữ nguyên ngữ cảnh). |
| **`kalodata`** | `kalodata_token_status` | Kiểm tra hoặc cập nhật mã KaloData Bearer Token mới vào `~/.kalopilot/token`. |
| **`chocode`** | `chocode_shop_product` | Lấy PDP chi tiết, danh sách SKU & giá, % hoa hồng Affiliate, review người mua, link chia sẻ, video KOL gắn giỏ theo `product_id`. |
| **`chocode`** | `chocode_creator` | Hồ sơ Creator, danh sách video mới nhất gắn giỏ, thống kê Affiliate theo `@username`. |
| **`chocode`** | `chocode_video` | Chi tiết video, tra cứu batch nhiều `aweme_id`, đọc bình luận, **tải thẳng file `.mp4` gốc không watermark**. |
| **`chocode`** | `chocode_search` | Tìm sản phẩm Shop, sản phẩm Affiliate, video gắn giỏ, KOL Affiliate, phòng Live theo từ khóa. |
| **`chocode`** | `chocode_list_endpoints` | Tra cứu offline toàn bộ **145 endpoint** & tham số OpenAPI (tốn 0 quota). |
| **`chocode`** | `chocode_call_api` | Gọi trực tiếp bất kỳ endpoint nào trong 145 endpoint `/v1/tiktok/<method>` (tự động chọn `GET`/`POST`). |
| **`chocode`** | `chocode_key_status` | Kiểm tra trạng thái cổng `/health`, số `quotaRemaining` còn lại hoặc đổi `X-API-Key`. |

---

### Cách 2 — Chạy nhanh qua Dòng lệnh (CLI — Node.js hoặc Python)

```bash
# 1. Kiểm tra kết nối cả 2 nền tảng
node ./kalodata_api/kalodata_client.mjs status
node ./chocode_api/chocode_client.mjs status

# 2. Hỏi KaloData từ CLI (bật chế độ tương thích gói Dùng thử)
KALODATA_TRIAL=1 python ./kalodata_api/kalodata_client.py ask "Top 10 sản phẩm ngành Điện tử tăng trưởng nhanh nhất tại VN 7 ngày qua"

# 3. Quét hồ sơ Creator & tải video MP4 không logo qua ChoCode CLI
node ./chocode_api/chocode_client.mjs creator daumegym31
node ./chocode_api/chocode_client.mjs download 7714567240179272981 "./downloads/video_goc.mp4"
```

> **Mẹo trên Windows PowerShell**: Khi truyền câu hỏi tiếng Việt dài, ưu tiên gọi qua MCP hoặc viết trong file `.py` / `.mjs` lưu chuẩn UTF-8 (chạy `python -X utf8 script.py`) để không bị lỗi bảng mã terminal.

---

### Cách 3 — Viết Script Python / Node.js tự động hóa hàng loạt

**Python (`tiktok_dual_platform.py`):**
```python
from tiktok_dual_platform import kalo, chocode, enrich_product_with_chocode

# Bước 1: Chỉ dùng ~1 điểm KaloData để lọc danh sách sản phẩm tiềm năng vĩ mô
report = kalo.ask(
    "Trong ngành Sức khỏe > Thực phẩm bổ sung tại VN 7 ngày qua, tìm sản phẩm đơn/video > 3, đơn < 5000",
    trial_mode=True,
)
print(report["markdown"])

# Bước 2: Dùng ChoCode đào sâu SKU, hoa hồng Affiliate, review & tải MP4 không logo (0 tốn điểm KaloData)
detail = enrich_product_with_chocode(
    product_id="1732173344297682359",
    keyword="Creatine NutraBio",
    download_dir="./downloads",
    max_downloads=3,
)
print("Quota ChoCode còn lại:", detail["chocode_quota_remaining"])
```

**Node.js (ES Module):**
```javascript
import { KaloDataClient } from './kalodata_api/kalodata_client.mjs';
import { ChoCodeTikTokClient } from './chocode_api/chocode_client.mjs';

const kalo = new KaloDataClient();
const tt = new ChoCodeTikTokClient();

const res = await kalo.ask('Top 10 sản phẩm Gia dụng bán chạy tại VN 7 ngày qua', { trialMode: true });
console.log(res.markdown);

const dl = await tt.downloadVideoNoWatermark('7714567240179272981', './downloads/sample.mp4');
console.log('Đã lưu MP4 không logo:', dl.savedTo, '| Quota còn:', tt.lastQuotaRemaining);
```

---

## 4. Cấu trúc thư mục dự án

```text
tiktok-api/
├── setup.mjs                                     # Cài đặt 1 lệnh trên máy mới (lưu key + đăng ký Global MCP & Skill)
├── tiktok_dual_platform.py                       # Module Python phối hợp song song KaloData + ChoCode
├── .mcp.json                                     # Cấu hình MCP tương đối cho Claude Code / Cursor / IDE
├── kalodata_api/                                 # SDK Python + SDK Node.js + MCP Server KaloData (KaloPilot)
│   ├── kalodata_client.py
│   ├── kalodata_client.mjs
│   ├── mcp_server.mjs
│   └── README.md
├── chocode_api/                                  # SDK Python + SDK Node.js + MCP Server ChoCode (145 endpoints)
│   ├── chocode_client.py
│   ├── chocode_client.mjs
│   ├── mcp_server.mjs
│   ├── schema/openapi.json                       # Full OpenAPI 3.0 schema của 145 endpoints TikTok App
│   └── README.md
└── .agents/skills/research-san-pham-tiktok-api/  # Agent Skill chuẩn + tài liệu tra cứu bộ lọc chi tiết
    ├── SKILL.md
    ├── scripts/pilot.sh
    └── references/
        ├── chocode-endpoints.md                  # Bảng tra cứu toàn bộ 145 endpoints ChoCode
        ├── kalodata-products.md
        ├── kalodata-videos.md
        ├── kalodata-shops.md
        ├── kalodata-creators.md
        ├── kalodata-livestreams.md
        ├── kalodata-categories.md
        └── kalodata-utilities.md
```

Tài liệu chi tiết cho từng module:
- **Hướng dẫn riêng KaloData API**: [`kalodata_api/README.md`](./kalodata_api/README.md)
- **Hướng dẫn riêng ChoCode 145 Endpoints**: [`chocode_api/README.md`](./chocode_api/README.md)
- **Quy trình Research 2 tầng cho AI Agent**: [`.agents/skills/research-san-pham-tiktok-api/SKILL.md`](./.agents/skills/research-san-pham-tiktok-api/SKILL.md)
