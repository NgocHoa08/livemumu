# LiveMira Clone — Tổng hợp LIVE TikTok có rương, túi theo thời gian thực

Bản sao đầy đủ giao diện và tính năng của **LiveMira (`dichvumxh.net/live/`)**, sử dụng dữ liệu kênh TikTok LIVE thực tế thời gian thực qua giao thức TikTok Webcast (`tiktok-live-connector`).

## Tính năng chính
- **Chỉ hiển thị phiên có Rương xu & Túi quà thật 100% (43 khu vực toàn cầu + Hạng League `A1`–`D5`):** Tự động thu thập **2.000+ kênh xếp hạng Giải đấu (`👑 A1`..`🥉 D5`) tại 43 quốc gia/khu vực** (`SA`, `JO`, `AE`, `KZ`, `UZ`, `KG`, `AZ`, `TR`, `VN`, `ID`, `TH`, `PH`, `MY`, `TW`, `SG`, `KR`, `JP`, `BR`, `MX`, `AR`, `CO`, `US`, `CA`, `GB`, `DE`, `FR`, `ES`, `IT`, `NL`, `BE`, `CH`, `PT`, `SE`, `NO`, `RO`, `PL`, `UA`, `AU`…), kết hợp bộ dò nền tốc độ cao (`22` kênh/14s kèm thu thập chéo `/webcast/feed/`) + mở rộng đồ thị phòng PK/Portal/Marquee liên vùng và duy trì **260 kết nối TikTok Webcast WebSocket song song** (`205` luồng neo + `55` luồng tuần tra nhanh mỗi `1.8s`).
- **Đầy đủ các tab Rương & Túi:**
  - **▣ Rương:** `Tất cả`, `20/16`, `Rương vàng`, `🔥 LIVE FEST`, `Ratio 1`, `Ratio ≥ 2`, `Ratio ≥ 4`, `Rương treo`, `Ratio ≥ 7`, `Tùy chỉnh`.
  - **♧ Túi:** `Tất cả`, `Level 2–10`, `Level 1`, `Level 0`, `Tùy chỉnh` (kèm yêu cầu tham gia và nút sao chép nhanh câu bình luận).
- **Hai chế độ hiển thị:** `☰ Danh sách (sắp theo giờ)` và `▦ Ô cố định (không trôi)` có thanh tiến trình đếm ngược riêng cho từng ô.
- **Bộ lọc Thời gian hai chiều & Chế độ “⚡ Săn nổ nhanh (10s – 45s)”:** Hỗ trợ cả `Thời gian tối thiểu` và `Thời gian tối đa` (`≤ 30s`, `≤ 45s`, `≤ 60s`, `≤ 90s`, `≤ 120s`). Các rương 3–5 phút vẫn được giữ ngầm ở nền và **tự động bật lên đầu danh sách** ngay giây đồng hồ đếm ngược tụt xuống ngưỡng chọn, đồng thời ưu tiên cao cho phòng đang đấu PK (`WebcastLinkMicBattle`) và phòng thả rương liên hoàn (`chest_drop_count`).
- **Tùy chọn đọc rương đếm dở (`TIKTOK_READ_COOKIE`):** Mặc định chạy 100% không cần tài khoản; nếu cấu hình thêm cookie đọc trong mục **Tùy chọn** hoặc biến môi trường `TIKTOK_READ_COOKIE`, luồng tuần tra sẽ gọi thêm `/webcast/room/in_room_banner/` để gom luôn các rương còn vài chục giây cuối.
- **Mở rương trên Điện thoại (Bot Telegram & Ghép nối QR Wi-Fi `/live/phone.html`):** Bắn rương tự động hoặc 1 chạm (`📲 Gửi ĐT`) sang ứng dụng TikTok trên điện thoại (`snssdk1180://` / `snssdk1233://`), hỗ trợ tự lấy `Chat ID` và tự thu hồi tin nhắn Telegram ngay khi rương đã nổ xong.
- **Bộ lọc nâng cao:** Lọc xu tối thiểu, ratio tối thiểu, đánh dấu `RƯƠNG LỚN`, lọc rương `VIEW < SUẤT`, lọc theo loại/trạng thái rương và từng level túi `0–10`.
- **Trang Bộ đếm riêng (`/live/counter.html`):** Theo dõi đồng hồ đếm ngược cỡ lớn cho từng phòng LIVE.
- **Chia sẻ kênh đang LIVE:** Nhập `@username` hoặc link TikTok LIVE để máy chủ kiểm tra trực tiếp trên TikTok và thêm ngay vào luồng quét WebSocket.
- **Giao diện Sáng / Tối, 4 bộ Font chữ, Đa ngôn ngữ (Tiếng Việt / English), Âm báo bíp Web Audio, Quản lý Gói Free / Plus / Pro & Mua Key VietQR.**

## Cách chạy

```powershell
npm.cmd install
npm.cmd start
```

Sau đó mở trình duyệt tại: `http://localhost:3000/live/`
