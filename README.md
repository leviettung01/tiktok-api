# TikTok & TikTok Shop Dual-Platform API Toolkit (`KaloData` + `ChoCode`)

Bộ công cụ hợp nhất **Zero-Dependency** (Python 3 & Node.js 18+ chuẩn, không cần cài thư viện ngoài) kết hợp song song **2 nền tảng dữ liệu TikTok & TikTok Shop**, đi kèm **2 Local MCP Servers** và **Agent Skill (`research-san-pham-tiktok-api`)** cho Google Antigravity, Claude Code, Cursor:

1. **KaloData (`kalodata_api` — KaloPilot AI)**: Phân tích thị trường vĩ mô, lọc sản phẩm thắng theo ngành hàng & phân khúc giá, doanh số/lượt bán 7 ngày & 30 ngày, tỷ lệ chuyển đổi `Đơn hàng / Video gắn giỏ`, tín hiệu Ads ROAS và trích xuất kịch bản video (tự động xử lý giới hạn gói Dùng thử `trial_mode`).
2. **ChoCode TikTok App API (`chocode_api` — 145 Endpoints)**: Truy xuất thời gian thực từ TikTok Mobile App (`X-Argus`, `X-Gorgon`, `X-Ladon`, `TicketGuard`): PDP sản phẩm, danh sách biến thể SKU, tỷ lệ hoa hồng Affiliate thực tế, đánh giá khách mua hàng, hồ sơ/video gắn giỏ của KOL/Creator, phòng Livestream và **tải trực tiếp file `.mp4` gốc không logo (No Watermark)**.

---

## Cài đặt nhanh trên máy mới (Windows / macOS / Linux)

Yêu cầu: **Node.js >= 18** (và **Python >= 3.8** nếu muốn viết script Python). Không cần `npm install` hay `pip install`.

```bash
git clone https://github.com/leviettung01/tiktok-api.git
cd tiktok-api
node setup.mjs
```

Hoặc truyền thẳng khóa API qua dòng lệnh (không cần nhập tay):

```bash
node setup.mjs --kalodata-token "YOUR_KALODATA_TOKEN" --chocode-key "tk_live_YOUR_CHOCODE_KEY"
```

### `node setup.mjs` tự động làm gì?
- Lưu khóa xác thực an toàn vào thư mục người dùng của máy (không bao giờ lưu trong Git):
  - KaloData Token: `~/.kalopilot/token` (hoặc biến môi trường `KALODATA_TOKEN`)
  - ChoCode API Key: `~/.chocode/api_key` (hoặc biến môi trường `CHOCODE_API_KEY`)
- Tự động đăng ký 2 MCP Server (`kalodata` và `chocode`) theo đúng đường dẫn thực tế trên máy mới vào cấu hình toàn cục của **Antigravity** (`~/.gemini/config/mcp_config.json`).
- File [`.mcp.json`](./.mcp.json) và Skill [`.agents/skills/research-san-pham-tiktok-api/SKILL.md`](./.agents/skills/research-san-pham-tiktok-api/SKILL.md) dùng đường dẫn tương đối nên tự động nhận diện ngay khi mở thư mục dự án.

---

## Kiểm tra trạng thái kết nối

```bash
# Kiểm tra KaloData token
node ./kalodata_api/kalodata_client.mjs status

# Kiểm tra ChoCode API key, gateway /health và số quota còn lại
node ./chocode_api/chocode_client.mjs status
```

---

## Sử dụng nhanh từ Code Python

```python
from tiktok_dual_platform import kalo, chocode, enrich_product_with_chocode

# 1. Lọc sản phẩm tiềm năng trên KaloData
report = kalo.ask(
    "Trong ngành Sức khỏe > Thực phẩm bổ sung tại VN 7 ngày qua, tìm sản phẩm đơn/video > 3, đơn < 5000",
    trial_mode=True,
)
print(report["markdown"])

# 2. Đào sâu SKU, hoa hồng Affiliate, video KOL gắn giỏ & tải MP4 không logo qua ChoCode
detail = enrich_product_with_chocode(
    product_id="1732173344297682359",
    keyword="Creatine NutraBio",
    download_dir="./downloads",
    max_downloads=3,
)
print("Quota ChoCode còn lại:", detail["chocode_quota_remaining"])
```

---

## Cấu trúc thư mục

```text
.
├── .agents/skills/research-san-pham-tiktok-api/  # Agent Skill + tài liệu tham chiếu 145 endpoints
├── chocode_api/                                  # SDK Python/Node + MCP Server + OpenAPI 145 endpoints
├── kalodata_api/                                 # SDK Python/Node + MCP Server cho KaloData (KaloPilot)
├── tiktok_dual_platform.py                       # Toolkit Python kết hợp KaloData + ChoCode
├── setup.mjs                                     # Script cài đặt 1 lệnh cho máy mới
└── .mcp.json                                     # Cấu hình MCP tương đối cho IDE hỗ trợ .mcp.json
```

Xem hướng dẫn chi tiết từng nền tảng tại:
- [`kalodata_api/README.md`](./kalodata_api/README.md)
- [`chocode_api/README.md`](./chocode_api/README.md)
- [`.agents/skills/research-san-pham-tiktok-api/SKILL.md`](./.agents/skills/research-san-pham-tiktok-api/SKILL.md)
