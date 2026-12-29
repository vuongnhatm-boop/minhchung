/**
 * Cấu hình bất biến của cổng dữ liệu minh chứng Tự đánh giá.
 * Trường PTDTNT THPT Lào Cai
 */
(function (global) {
  "use strict";

  const APP_CONFIG = Object.freeze({
    schoolName: "TRƯỜNG PTDTNT THPT LÀO CAI",
    schoolFullName: "Trường Phổ thông Dân tộc Nội trú THPT Lào Cai",
    standardDocument: "Thông tư 57",
    dataMode: "json_url", // "empty" | "json_url" | "apps_script"
    jsonEndpoint: "https://script.google.com/macros/s/AKfycbz25f0RfEmyFyEbluTJno67-6tA5aVVW1m8f7CEZiOSb_-OCcuZugaxiODkqrSFFBpv/exec",
    searchDebounceMs: 140,
    maxSearchLength: 160,
    // Chỉ chấp nhận liên kết https:// từ tên miền Google Drive / Docs tin cậy
    allowedLinkHosts: Object.freeze(["drive.google.com", "docs.google.com"]),
    tabs: Object.freeze([
      Object.freeze({ id: "all", label: "Tất cả" }),
      Object.freeze({ id: "TC1", label: "Tiêu chuẩn 1" }),
      Object.freeze({ id: "TC2", label: "Tiêu chuẩn 2" }),
      Object.freeze({ id: "TC3", label: "Tiêu chuẩn 3" }),
      Object.freeze({ id: "TC4", label: "Tiêu chuẩn 4" }),
      Object.freeze({ id: "BC", label: "Báo cáo TĐG" }),
    ]),
    sectionOrder: Object.freeze(["BC", "TC1", "TC2", "TC3", "TC4"]),
    sections: Object.freeze({
      BC: Object.freeze({
        id: "BC",
        badge: "BC",
        title: "BÁO CÁO TỰ ĐÁNH GIÁ CÔNG TÁC ĐẢM BẢO CHẤT LƯỢNG GIÁO DỤC",
        emptyTitle: "Chưa có báo cáo tự đánh giá nào được tải lên",
        emptyDescription:
          "Khu vực này sẽ hiển thị các báo cáo TĐG và danh mục mã hóa minh chứng khi kết nối dữ liệu backend hoặc Google Drive.",
      }),
      TC1: Object.freeze({
        id: "TC1",
        badge: "TC1",
        title: "TIÊU CHUẨN 1. QUẢN TRỊ NHÀ TRƯỜNG VÀ BẢO ĐẢM CHẤT LƯỢNG",
        emptyTitle: "Chưa có mã minh chứng hoặc tệp thuộc Tiêu chuẩn 1",
        emptyDescription:
          "Danh sách Tiêu chí, mã minh chứng (MC.1.x.xx) và tệp đính kèm sẽ hiển thị tại đây sau khi đồng bộ dữ liệu.",
      }),
      TC2: Object.freeze({
        id: "TC2",
        badge: "TC2",
        title: "TIÊU CHUẨN 2. PHÁT TRIỂN ĐỘI NGŨ",
        emptyTitle: "Chưa có mã minh chứng hoặc tệp thuộc Tiêu chuẩn 2",
        emptyDescription:
          "Danh sách Tiêu chí, mã minh chứng (MC.2.x.xx) và tệp đính kèm sẽ hiển thị tại đây sau khi đồng bộ dữ liệu.",
      }),
      TC3: Object.freeze({
        id: "TC3",
        badge: "TC3",
        title: "TIÊU CHUẨN 3. THỰC HIỆN CHƯƠNG TRÌNH, ĐỔI MỚI PHƯƠNG PHÁP GIÁO DỤC VÀ PHÁT TRIỂN NGƯỜI HỌC",
        emptyTitle: "Chưa có mã minh chứng hoặc tệp thuộc Tiêu chuẩn 3",
        emptyDescription:
          "Danh sách Tiêu chí, mã minh chứng (MC.3.x.xx) và tệp đính kèm sẽ hiển thị tại đây sau khi đồng bộ dữ liệu.",
      }),
      TC4: Object.freeze({
        id: "TC4",
        badge: "TC4",
        title: "TIÊU CHUẨN 4. ĐIỀU KIỆN GIÁO DỤC, MÔI TRƯỜNG AN TOÀN VÀ PHỐI HỢP XÃ HỘI",
        emptyTitle: "Chưa có mã minh chứng hoặc tệp thuộc Tiêu chuẩn 4",
        emptyDescription:
          "Danh sách Tiêu chí, mã minh chứng (MC.4.x.xx) và tệp đính kèm sẽ hiển thị tại đây sau khi đồng bộ dữ liệu.",
      }),
    }),
  });

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { APP_CONFIG };
  } else {
    global.APP_CONFIG = APP_CONFIG;
  }
})(typeof window !== "undefined" ? window : globalThis);
