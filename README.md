# Cổng Dữ liệu Minh chứng Tự đánh giá — Trường PTDTNT THPT Lào Cai

Giao diện frontend (HTML/CSS/JS thuần, không cần bundler) phục vụ tra cứu hồ sơ minh chứng Tự đánh giá theo **Thông tư 57** cho **Trường Phổ thông Dân tộc Nội trú THPT Lào Cai**.

Hiện tại dự án đang ở giai đoạn **frontend hoàn chỉnh với khung dữ liệu trống** (chưa nạp báo cáo, mã minh chứng hay tệp), sẵn sàng kết nối backend (`JSON API` hoặc `Google Apps Script`).

## Cấu trúc thư mục

```text
├── index.html                        # Trang chính (HTML5 + CSP + chuẩn truy cập)
├── README.md
├── assets/
│   ├── images/
│   │   ├── anh-bia-truong-ptdtnt-thpt-lao-cai.jpg
│   │   └── logo-ptdtnt-thpt-lao-cai.jpg
│   ├── css/
│   │   └── styles.css                # Biến màu, responsive desktop/tablet/mobile, print
│   └── js/
│       ├── config.js                 # Cấu hình trường, tab, khung BC & TC1–TC4
│       ├── data-schema.js            # Kiểm tra dữ liệu, chống trùng, lọc URL HTTPS, tìm tiếng Việt
│       ├── data-service.js           # Lớp dữ liệu trống & adapter nối JSON/Apps Script
│       ├── ui-renderer.js            # Render DOM an toàn (không dùng innerHTML)
│       └── app.js                    # Điều phối trạng thái, tìm kiếm, lọc & phím tắt
└── tests/
    └── verify-schema.mjs             # Bộ kiểm thử tự động (Node.js thuần)
```

## Tính năng đã hoàn thiện

- Lọc theo tab: `Tất cả`, `Tiêu chuẩn 1`, `Tiêu chuẩn 2`, `Tiêu chuẩn 3`, `Tiêu chuẩn 4`, `Báo cáo TĐG` (hỗ trợ hash URL `#TC1`, `#BC`...).
- Tìm kiếm nhanh không phân biệt dấu tiếng Việt (hỗ trợ phím tắt `/` hoặc `Ctrl+K`, `Escape` để xóa).
- Lọc trạng thái tệp: `Tất cả`, `Đã có tệp`, `Chưa có tệp`.
- **Thẻ thống kê động** tự động cập nhật theo tab và bộ lọc hiện tại.
- Nút `Làm mới` với hiệu ứng tải mượt, thông báo toast và xử lý trạng thái lỗi/thử lại.
- Tối ưu thiết bị di động: thanh điều hướng 1 hàng cuộn ngang, không tràn/đè chữ.
- Tối ưu in ấn (`@media print`) và tôn trọng thiết lập `prefers-reduced-motion`.

## Bảo mật & Toàn vẹn dữ liệu

- Content Security Policy (CSP) khai báo trực tiếp trong `index.html`.
- Render DOM hoàn toàn bằng `document.createElement` + `textContent` (không dùng `innerHTML`).
- Mọi liên kết ngoài bắt buộc là `https://` hợp lệ, không chứa thông tin đăng nhập, kèm `rel="noopener noreferrer"`.
- Tự động chuẩn hóa ngày, phân loại nhãn định dạng (`PDF`, `DOC`, `XLS`, `PPT`, `IMG`, `FILE`), loại bỏ mã/tệp trùng và đóng băng sâu (`Object.freeze`) sau khi nạp.

## Chạy cục bộ & kiểm thử

Mở bằng live server bất kỳ (hoặc Python):

```powershell
python -m http.server 8080
```

Sau đó truy cập `http://localhost:8080`.

Chạy bộ kiểm thử tự động schema & bảo mật tĩnh:

```powershell
node tests/verify-schema.mjs
```

## Hướng dẫn kết nối Backend sau này

Trong `assets/js/config.js`:

- **Chế độ JSON / Google Apps Script Web App:** xem hướng dẫn chi tiết từng bước trong [backend/google-apps-script/HUONG_DAN_TRIEN_KHAI.md](backend/google-apps-script/HUONG_DAN_TRIEN_KHAI.md), sau đó đổi `dataMode: "json_url"` và điền `jsonEndpoint: "https://script.google.com/macros/s/.../exec"`.
- **Chế độ Google Apps Script (`HtmlService`):** đổi `dataMode: "apps_script"` và cung cấp hàm server `getEvidenceData()` trả về JSON cùng cấu trúc bên dưới.
- `allowedLinkHosts` đã mặc định giới hạn an toàn `["drive.google.com", "docs.google.com"]`.

```json
{
  "updatedAt": "2026-12-21",
  "sections": {
    "BC": {
      "folderUrl": "https://drive.google.com/drive/folders/...",
      "files": [
        { "id": "file-1", "name": "Báo cáo TĐG.pdf", "url": "https://drive.google.com/file/d/.../view", "updatedAt": "2026-12-21" }
      ]
    },
    "TC1": {
      "folderUrl": "https://drive.google.com/drive/folders/...",
      "items": [
        {
          "code": "MC.1.1.01",
          "criterion": "Tiêu chí 1.1. Tầm nhìn, sứ mạng",
          "title": "Kế hoạch chiến lược phát triển nhà trường",
          "folderUrl": "https://drive.google.com/drive/folders/...",
          "storageType": "digital",
          "files": []
        }
      ]
    }
  }
}
```
