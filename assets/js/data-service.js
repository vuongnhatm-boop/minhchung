/**
 * Lớp truy cập dữ liệu (Data Service).
 * Mặc định trả về khung dữ liệu trống để phát triển frontend trước.
 * Khi ghép backend sau này chỉ cần đổi APP_CONFIG.dataMode sang "json_url" hoặc "apps_script".
 */
(function (global) {
  "use strict";

  const EMPTY_RAW_DATASET = Object.freeze({
    updatedAt: "",
    sections: Object.freeze({
      BC: Object.freeze({ folderUrl: "", files: Object.freeze([]) }),
      TC1: Object.freeze({ folderUrl: "", items: Object.freeze([]) }),
      TC2: Object.freeze({ folderUrl: "", items: Object.freeze([]) }),
      TC3: Object.freeze({ folderUrl: "", items: Object.freeze([]) }),
      TC4: Object.freeze({ folderUrl: "", items: Object.freeze([]) }),
    }),
  });

  let cachedDataset = null;

  function getConfig() {
    return global.APP_CONFIG;
  }

  function getSchema() {
    return global.EvidenceSchema;
  }

  function normalizeDataset(raw) {
    const config = getConfig();
    const schema = getSchema();
    const normalized = schema.validateAndNormalizeDataset(raw, {
      sectionOrder: config.sectionOrder,
      allowedLinkHosts: config.allowedLinkHosts,
    });
    if (normalized.warnings.length > 0 && typeof console !== "undefined") {
      console.warn("[EvidenceSchema] Cảnh báo kiểm tra dữ liệu:", normalized.warnings);
    }
    return normalized;
  }

  /**
   * Đọc dữ liệu từ Google Apps Script / JSON endpoint (không dùng custom header để tránh lỗi CORS preflight).
   */
  async function fetchFromJsonEndpoint(url, forceRefresh = false) {
    const schema = getSchema();
    const safeUrl = schema.sanitizeHttpsUrl(url);
    if (!safeUrl) {
      throw new Error("Đường dẫn dữ liệu (jsonEndpoint) không hợp lệ hoặc chưa dùng HTTPS.");
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(safeUrl, {
        method: "GET",
        redirect: "follow",
        credentials: "omit",
        cache: forceRefresh ? "no-store" : "default",
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`Không thể tải dữ liệu (mã HTTP ${response.status}).`);
      }
      const payload = await response.json();
      // Google Apps Script ContentService luôn trả HTTP 200, nên kiểm tra thêm cờ error
      if (payload && payload.error === true) {
        throw new Error(payload.message || "Lỗi phía máy chủ Google Apps Script.");
      }
      return payload;
    } catch (err) {
      if (err && err.name === "AbortError") {
        throw new Error("Quá thời gian chờ phản hồi từ Google Drive. Vui lòng thử lại.");
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Đọc dữ liệu từ Google Apps Script (khi nhúng vào HtmlService).
   */
  function fetchFromAppsScript() {
    return new Promise((resolve, reject) => {
      if (
        typeof google === "undefined" ||
        !google.script ||
        !google.script.run ||
        typeof google.script.run.withSuccessHandler !== "function"
      ) {
        reject(new Error("Không tìm thấy môi trường Google Apps Script."));
        return;
      }
      google.script.run
        .withSuccessHandler(resolve)
        .withFailureHandler((err) => {
          reject(new Error((err && err.message) || "Lỗi tải dữ liệu từ Google Drive."));
        })
        .getEvidenceData();
    });
  }

  /**
   * Hàm công khai tải và xác thực dữ liệu.
   */
  async function loadDataset(options = {}) {
    const forceRefresh = Boolean(options.forceRefresh);
    if (cachedDataset && !forceRefresh) {
      return { dataset: cachedDataset, source: getConfig().dataMode };
    }

    const config = getConfig();
    let rawData = EMPTY_RAW_DATASET;

    if (config.dataMode === "json_url") {
      rawData = await fetchFromJsonEndpoint(config.jsonEndpoint, forceRefresh);
    } else if (config.dataMode === "apps_script") {
      rawData = await fetchFromAppsScript();
    }

    cachedDataset = normalizeDataset(rawData);
    return { dataset: cachedDataset, source: config.dataMode };
  }

  function clearCache() {
    cachedDataset = null;
  }

  global.DataService = Object.freeze({
    loadDataset,
    clearCache,
  });
})(window);
