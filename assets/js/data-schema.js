/**
 * Kiểm tra cấu trúc, chuẩn hóa dữ liệu, chống trùng lặp và bảo mật URL.
 * Dùng chung được cho cả trình duyệt và kiểm thử tự động Node.js.
 */
(function (global) {
  "use strict";

  const EXT_MAP = Object.freeze({
    pdf: "PDF",
    doc: "DOC",
    docx: "DOC",
    rtf: "DOC",
    odt: "DOC",
    xls: "XLS",
    xlsx: "XLS",
    csv: "XLS",
    ods: "XLS",
    ppt: "PPT",
    pptx: "PPT",
    odp: "PPT",
    png: "IMG",
    jpg: "IMG",
    jpeg: "IMG",
    webp: "IMG",
    gif: "IMG",
  });

  /**
   * Chuẩn hóa chuỗi văn bản an toàn, loại bỏ ký tự điều khiển ẩn.
   */
  function cleanText(value, maxLength = 300) {
    if (typeof value !== "string") return "";
    // Loại bỏ ký tự điều khiển ASCII (trừ khoảng trắng thông thường)
    const stripped = value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
    return stripped.length > maxLength ? stripped.slice(0, maxLength).trim() : stripped;
  }

  /**
   * Chuẩn hóa tiếng Việt không dấu để tìm kiếm chính xác, không phân biệt hoa/thường.
   */
  function normalizeSearchText(value) {
    const cleaned = cleanText(value, 500);
    if (!cleaned) return "";
    return cleaned
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[đĐ]/g, "d")
      .toLowerCase();
  }

  /**
   * Kiểm tra và làm sạch URL ngoài: chỉ chấp nhận https://
   * Chặn hoàn toàn javascript:, data:, vbscript:, http: không bảo mật.
   */
  function sanitizeHttpsUrl(rawUrl, allowedHosts = []) {
    if (typeof rawUrl !== "string") return "";
    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > 2048) return "";

    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch {
      return "";
    }

    if (parsed.protocol !== "https:") return "";
    if (parsed.username || parsed.password) return "";

    if (Array.isArray(allowedHosts) && allowedHosts.length > 0) {
      const host = parsed.hostname.toLowerCase();
      const matched = allowedHosts.some((allowed) => {
        const domain = String(allowed || "").toLowerCase().trim();
        return domain && (host === domain || host.endsWith("." + domain));
      });
      if (!matched) return "";
    }

    return parsed.toString();
  }

  /**
   * Xác định nhãn định dạng tệp từ tên tệp hoặc thuộc tính type/ext.
   */
  function resolveFileBadge(fileName, explicitType = "") {
    const normalizedType = cleanText(explicitType, 16).toLowerCase();
    if (EXT_MAP[normalizedType]) return EXT_MAP[normalizedType];
    if (["PDF", "DOC", "XLS", "PPT", "IMG", "FILE"].includes(normalizedType.toUpperCase())) {
      return normalizedType.toUpperCase();
    }

    const name = cleanText(fileName, 260).toLowerCase();
    const dotIndex = name.lastIndexOf(".");
    if (dotIndex !== -1 && dotIndex < name.length - 1) {
      const ext = name.slice(dotIndex + 1);
      if (EXT_MAP[ext]) return EXT_MAP[ext];
    }
    return "FILE";
  }

  /**
   * Định dạng ngày an toàn về DD/MM/YYYY. Trả "" nếu không hợp lệ.
   */
  function formatDateSafe(rawDate) {
    if (!rawDate) return "";
    if (typeof rawDate === "string") {
      const trimmed = rawDate.trim();
      if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) return trimmed;
      const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (isoMatch) {
        return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
      }
    }

    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) return "";
    const day = String(parsed.getDate()).padStart(2, "0");
    const month = String(parsed.getMonth() + 1).padStart(2, "0");
    const year = parsed.getFullYear();
    return `${day}/${month}/${year}`;
  }

  /**
   * Đóng băng sâu để đảm bảo toàn vẹn dữ liệu trong suốt vòng đời hiển thị.
   */
  function deepFreeze(obj) {
    if (!obj || typeof obj !== "object" || Object.isFrozen(obj)) return obj;
    Object.freeze(obj);
    for (const key of Object.keys(obj)) {
      deepFreeze(obj[key]);
    }
    return obj;
  }

  /**
   * Chuẩn hóa 1 bản ghi tệp và loại bỏ tệp thiếu tên hoặc trùng lặp.
   */
  function normalizeFileList(rawFiles, allowedHosts, warnings, contextLabel) {
    if (!Array.isArray(rawFiles)) return [];
    const seen = new Set();
    const result = [];

    for (const raw of rawFiles) {
      if (!raw || typeof raw !== "object") {
        warnings.push(`${contextLabel}: bỏ qua tệp không đúng định dạng object.`);
        continue;
      }

      const name = cleanText(raw.name, 260);
      if (!name) {
        warnings.push(`${contextLabel}: bỏ qua tệp thiếu tên.`);
        continue;
      }

      const url = sanitizeHttpsUrl(raw.url, allowedHosts);
      if (raw.url && !url) {
        warnings.push(`${contextLabel}: URL không hợp lệ hoặc không phải https cho "${name}".`);
      }

      const id = cleanText(raw.id, 128);
      const dedupeKey = id ? `id:${id}` : `file:${normalizeSearchText(name)}|${url}`;
      if (seen.has(dedupeKey)) {
        warnings.push(`${contextLabel}: phát hiện và loại bỏ tệp trùng "${name}".`);
        continue;
      }
      seen.add(dedupeKey);

      const updatedAt = formatDateSafe(raw.updatedAt);
      const badge = resolveFileBadge(name, raw.fileType || raw.ext);

      result.push({
        id: id || dedupeKey,
        name,
        url,
        badge,
        updatedAt,
        searchKey: normalizeSearchText(`${name} ${badge}`),
      });
    }

    result.sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true, sensitivity: "base" }));
    return result;
  }

  /**
   * Chuẩn hóa 1 mã minh chứng (MC.x.x.xx).
   */
  function normalizeEvidenceItems(rawItems, sectionId, allowedHosts, warnings) {
    if (!Array.isArray(rawItems)) return [];
    const seenCodes = new Set();
    const result = [];

    for (const raw of rawItems) {
      if (!raw || typeof raw !== "object") {
        warnings.push(`${sectionId}: bỏ qua mục minh chứng không hợp lệ.`);
        continue;
      }

      const code = cleanText(raw.code, 40).toUpperCase();
      const title = cleanText(raw.title, 300);
      if (!code && !title) {
        warnings.push(`${sectionId}: bỏ qua mục thiếu cả mã lẫn tên minh chứng.`);
        continue;
      }

      const codeKey = code || normalizeSearchText(title);
      if (seenCodes.has(codeKey)) {
        warnings.push(`${sectionId}: phát hiện mã minh chứng trùng "${code || title}".`);
        continue;
      }
      seenCodes.add(codeKey);

      const criterion = cleanText(raw.criterion, 220);
      const folderUrl = sanitizeHttpsUrl(raw.folderUrl, allowedHosts);
      if (raw.folderUrl && !folderUrl) {
        warnings.push(`${sectionId} (${code || title}): folderUrl không an toàn nên đã bỏ qua.`);
      }

      const storageType = raw.storageType === "paper" ? "paper" : "digital";
      const files = normalizeFileList(raw.files, allowedHosts, warnings, `${sectionId}/${code || title}`);

      result.push({
        code,
        criterion,
        title,
        folderUrl,
        storageType,
        files,
        searchKey: normalizeSearchText(`${code} ${criterion} ${title}`),
      });
    }

    result.sort((a, b) => {
      const criterionCmp = a.criterion.localeCompare(b.criterion, "vi", { numeric: true, sensitivity: "base" });
      if (criterionCmp !== 0) return criterionCmp;
      return a.code.localeCompare(b.code, "vi", { numeric: true, sensitivity: "base" });
    });

    return result;
  }

  /**
   * Xác thực và chuẩn hóa toàn bộ dataset đầu vào từ backend.
   */
  function validateAndNormalizeDataset(rawDataset, options = {}) {
    const warnings = [];
    const sectionOrder = Array.isArray(options.sectionOrder)
      ? options.sectionOrder
      : ["BC", "TC1", "TC2", "TC3", "TC4"];
    const allowedHosts = Array.isArray(options.allowedLinkHosts) ? options.allowedLinkHosts : [];

    const source = rawDataset && typeof rawDataset === "object" ? rawDataset : {};
    const rawSections = source.sections && typeof source.sections === "object" ? source.sections : {};

    const normalizedSections = {};
    for (const sectionId of sectionOrder) {
      const rawSec = rawSections[sectionId] && typeof rawSections[sectionId] === "object"
        ? rawSections[sectionId]
        : {};
      const folderUrl = sanitizeHttpsUrl(rawSec.folderUrl, allowedHosts);
      if (rawSec.folderUrl && !folderUrl) {
        warnings.push(`${sectionId}: folderUrl không hợp lệ nên đã bỏ qua.`);
      }

      if (sectionId === "BC") {
        const files = normalizeFileList(rawSec.files, allowedHosts, warnings, sectionId);
        normalizedSections[sectionId] = {
          id: sectionId,
          folderUrl,
          files,
          items: [],
        };
      } else {
        const items = normalizeEvidenceItems(rawSec.items, sectionId, allowedHosts, warnings);
        normalizedSections[sectionId] = {
          id: sectionId,
          folderUrl,
          files: [],
          items,
        };
      }
    }

    const updatedAt = formatDateSafe(source.updatedAt);

    return deepFreeze({
      updatedAt,
      sections: normalizedSections,
      warnings,
    });
  }

  /**
   * Tính toán thống kê tổng hợp chính xác cho các mục đang hiển thị.
   */
  function computeStats(filteredSections) {
    let totalCodes = 0;
    let filledCodes = 0;
    let totalFiles = 0;

    for (const sec of filteredSections) {
      if (sec.id === "BC") {
        totalFiles += sec.files.length;
        continue;
      }
      totalCodes += sec.items.length;
      for (const item of sec.items) {
        totalFiles += item.files.length;
        if (item.files.length > 0) {
          filledCodes += 1;
        }
      }
    }

    return { totalCodes, filledCodes, totalFiles };
  }

  const EvidenceSchema = Object.freeze({
    cleanText,
    normalizeSearchText,
    sanitizeHttpsUrl,
    resolveFileBadge,
    formatDateSafe,
    validateAndNormalizeDataset,
    computeStats,
  });

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { EvidenceSchema };
  } else {
    global.EvidenceSchema = EvidenceSchema;
  }
})(typeof window !== "undefined" ? window : globalThis);
