# KaloData API & MCP Server (`kalodata_api`)

Bộ thư viện gọi API **KaloData (KaloPilot)** trực tiếp từ code (**Python** & **Node.js**) kèm **Local MCP Server** dùng chung token tại `~/.kalopilot/token` (hoặc biến môi trường `KALODATA_TOKEN`).

## 1. Gọi từ Code Python

```python
from kalodata_api import KaloDataClient

client = KaloDataClient()

# Gửi câu hỏi & tự động chờ kết quả (tự động xử lý giới hạn gói Dùng thử nếu gặp MEMBERSHIP_REQUIRED)
res = client.ask(
    "Trong ngành Sức khỏe > Thực phẩm bổ sung tại Việt Nam 7 ngày qua, tìm sản phẩm có tỷ lệ đơn/video > 3",
    trial_mode=True,
)
print(res["markdown"])

# Hỏi nối tiếp (multi-turn) trên cùng phiên:
follow_up = client.ask(
    "Phân tích sâu sản phẩm đứng đầu phân khúc 300k-500k",
    task_id=res["task_id"],
    trial_mode=True,
)
print(follow_up["markdown"])
```

Chạy nhanh qua dòng lệnh (CLI):
```bash
python ./kalodata_api/kalodata_client.py status
python ./kalodata_api/kalodata_client.py ask "Top sản phẩm ngành Sức khỏe tại VN 7 ngày qua"
```

---

## 2. Gọi từ Code Node.js (ES Module)

```javascript
import { KaloDataClient } from './kalodata_api/kalodata_client.mjs';

const client = new KaloDataClient();

const res = await client.ask(
  'Trong ngành Sức khỏe > Thực phẩm bổ sung tại Việt Nam 7 ngày qua, tìm sản phẩm có tỷ lệ đơn/video > 3',
  { trialMode: true }
);
console.log(res.markdown);
```

Chạy nhanh qua dòng lệnh (CLI):
```bash
node ./kalodata_api/kalodata_client.mjs status
node ./kalodata_api/kalodata_client.mjs ask "Top sản phẩm ngành Sức khỏe tại VN 7 ngày qua"
```

---

## 3. Công cụ MCP (`kalodata`)

MCP Server tại `./kalodata_api/mcp_server.mjs` cung cấp 4 công cụ:
- `kalodata_ask`: Gửi câu hỏi tiếng Việt/Anh và tự động chờ trả về báo cáo Markdown hoàn chỉnh (mặc định bật `trial_mode: true` để tương thích gói Dùng thử).
- `kalodata_submit`: Gửi câu hỏi bất đồng bộ và nhận ngay `task_id`.
- `kalodata_get_result`: Lấy hoặc chờ kết quả từ `task_id`.
- `kalodata_token_status`: Kiểm tra hoặc cập nhật mã token trong `~/.kalopilot/token`.
