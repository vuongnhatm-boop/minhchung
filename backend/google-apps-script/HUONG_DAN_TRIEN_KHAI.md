# Hướng dẫn triển khai Backend Google Apps Script (Google Drive)

Backend này đọc trực tiếp cây thư mục Google Drive của **Trường PTDTNT THPT Lào Cai** và trả JSON cho web Vercel (`minhchungntlc.vercel.app`) — có **Cache nhiều mảnh (`CacheService`)** để tải nhanh và **Lock chống quá tải**.

---

## Bước 1: Tạo thư mục gốc trên Google Drive

1. Mở [Google Drive](https://drive.google.com/) bằng tài khoản quản lý của nhà trường.
2. Tạo 1 thư mục mới, ví dụ: `Minh chứng TĐG - PTDTNT THPT Lào Cai`.
3. Mở thư mục đó, copy **Folder ID** trên thanh địa chỉ:
   `https://drive.google.com/drive/folders/`**`1abcDEF...xyz`**
4. **Chia sẻ quyền xem** (bắt buộc để người xem mở được tệp PDF):
   - Bấm chuột phải vào thư mục gốc → **Chia sẻ (Share)** → **Quyền truy cập chung** → chọn **Bất kỳ ai có đường liên kết** → **Người xem (Viewer)**.

---

## Bước 2: Tạo project Google Apps Script

1. Mở [script.google.com](https://script.google.com/) → **Dự án mới (New project)**.
2. Đổi tên project thành: `API Minh chung PTDTNT THPT Lao Cai`.
3. Mở file `Code.gs` mặc định, xóa hết nội dung cũ và dán toàn bộ nội dung file [Code.gs](Code.gs) vào rồi nhấn **Lưu (`Ctrl+S`)**.
4. *(Tùy chọn)* Vào **Cài đặt dự án (Project Settings)** → bật **Hiển thị tệp kê khai "appsscript.json"**, rồi thay bằng nội dung [appsscript.json](appsscript.json).

---

## Bước 3: Khai báo `ROOT_FOLDER_ID`

1. Trong **Cài đặt dự án (Project Settings)** → cuộn xuống **Thuộc tính tập lệnh (Script Properties)** → **Thêm thuộc tính tập lệnh**:
   - **Thuộc tính:** `ROOT_FOLDER_ID` | **Giá trị:** `<Folder ID ở Bước 1>`
   - *(Tùy chọn)* **Thuộc tính:** `REFRESH_TOKEN` | **Giá trị:** `<chuỗi ngẫu nhiên bí mật>` (chỉ cần nếu muốn ép làm mới cache qua `?refresh=1&token=...`)
   - *(Tùy chọn)* **Thuộc tính:** `CACHE_TTL_SEC` | **Giá trị:** `600` (10 phút)
2. Quay lại trình soạn thảo, chọn hàm **`createStarterFolders`** trên thanh công cụ → nhấn **Chạy (Run)** (chấp nhận cấp quyền đọc/ghi Google Drive 1 lần). Hàm này tự tạo 5 thư mục cấp 1 trống:
   - `Báo cáo TĐG`
   - `Tiêu chuẩn 1`
   - `Tiêu chuẩn 2`
   - `Tiêu chuẩn 3`
   - `Tiêu chuẩn 4`
3. Tiếp theo chọn hàm **`testSetup`** → nhấn **Chạy (Run)** để kiểm tra JSON trả về thành công trong **Nhật ký thực thi (Execution log)**.

---

## Bước 4: Deploy thành Web App (`/exec`)

1. Nhấn **Triển khai (Deploy)** → **Tùy chọn triển khai mới (New deployment)**.
2. Chọn loại: **Ứng dụng web (Web app)**.
3. Cấu hình:
   - **Thực thi dưới dạng (Execute as):** `Tôi (Me)`
   - **Người có quyền truy cập (Who has access):** `Bất kỳ ai (Anyone)`
4. Nhấn **Triển khai (Deploy)** → copy URL kết thúc bằng **`/exec`**.
5. Mở thử URL `/exec` trên trình duyệt — thấy JSON dạng `{"updatedAt":"...","sections":{...}}` là thành công!

---

## Bước 5: Tạo Trigger tự làm mới cache (khuyến nghị)

1. Vào biểu tượng **Kích hoạt (Triggers)** (hình đồng hồ bên trái).
2. Nhấn **Thêm trình kích hoạt (Add Trigger)**:
   - Chọn hàm: `buildAndCacheEvidenceData`
   - Nguồn sự kiện: `Theo thời gian (Time-driven)`
   - Loại: `Đồng hồ phút (Minutes timer)` → `Mỗi 15 phút`
3. Nhấn **Lưu**. Nhờ bước này, khách truy cập web luôn nhận dữ liệu tức thì mà không phải chờ Google Drive quét lại.

---

## Bước 6: Nối URL `/exec` vào web Vercel

Gửi URL `/exec` cho mình, hoặc tự mở [assets/js/config.js](../../assets/js/config.js) và sửa 2 dòng:

```js
dataMode: "json_url",
jsonEndpoint: "https://script.google.com/macros/s/XXXXXXXX/exec",
```

Commit & push lên GitHub → Vercel tự cập nhật trong ~10 giây!

---

## Quy ước đặt tên thư mục trên Google Drive

- **Cấp 1** (trong thư mục gốc):
  - `Báo cáo TĐG` (hoặc bất kỳ tên nào chứa `Báo cáo`, `TĐG`, `BC`)
  - `Tiêu chuẩn 1`, `Tiêu chuẩn 2`, `Tiêu chuẩn 3`, `Tiêu chuẩn 4` (hoặc `TC1`–`TC4`)
- **Cấp 2** (trong từng Tiêu chuẩn):
  - `Tiêu chí 1.1. Tầm nhìn, sứ mạng, mục tiêu và kế hoạch phát triển`
- **Cấp 3** (trong từng Tiêu chí):
  - `MC.1.1.01 Kế hoạch chiến lược phát triển nhà trường`
  - Nếu là hồ sơ giấy, ghi thêm `(Hồ sơ giấy)` hoặc `Lưu tại trường` ở cuối tên thư mục → web tự gắn nhãn **Hồ sơ giấy**.
- **Tệp minh chứng:** đặt trong thư mục `MC.x.x.xx` (khuyến nghị dùng PDF để đoàn đánh giá mở xem nhanh trực tiếp trên Drive).
