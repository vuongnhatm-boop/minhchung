/**
 * Backend Google Apps Script đọc cây thư mục Google Drive và xuất JSON chuẩn
 * cho cổng dữ liệu minh chứng Tự đánh giá - Trường PTDTNT THPT Lào Cai.
 *
 * Cách cấu hình (khuyến nghị lưu trong Project Settings -> Script Properties):
 *   - ROOT_FOLDER_ID : ID thư mục gốc trên Google Drive (bắt buộc)
 *   - REFRESH_TOKEN  : Mã bí mật tùy chọn để ép làm mới cache qua ?refresh=1&token=...
 *   - CACHE_TTL_SEC  : Thời gian lưu đệm (giây), mặc định 600 (10 phút)
 */

var DEFAULT_ROOT_FOLDER_ID = "1SpNy5hUcRHzZToRAjgA6qWBXmK9212lJ"; // ID thư mục gốc Google Drive Minh chứng TĐG
var CACHE_PREFIX = "PTDTNT_MC_V1_";
var CACHE_META_KEY = CACHE_PREFIX + "META";
var CACHE_REFRESH_COOLDOWN_KEY = CACHE_PREFIX + "REFRESH_COOLDOWN";
var CHUNK_SIZE = 28000; // An toàn dưới giới hạn 100KB UTF-8 mỗi key của CacheService (tính cả ký tự tiếng Việt đa byte)
var DEFAULT_CACHE_TTL_SEC = 600;
var REFRESH_COOLDOWN_SEC = 60;
var TIMEZONE = "Asia/Ho_Chi_Minh";

var SECTION_ORDER = ["BC", "TC1", "TC2", "TC3", "TC4"];

var PAPER_KEYWORDS = [
  "ho so giay",
  "ban giay",
  "luu tai truong",
  "luu giay",
];

var MIME_EXT_MAP = {
  "application/pdf": "pdf",
  "application/vnd.google-apps.document": "doc",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "doc",
  "application/vnd.google-apps.spreadsheet": "xls",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xls",
  "application/vnd.google-apps.presentation": "ppt",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "ppt",
  "image/png": "img",
  "image/jpeg": "img",
  "image/webp": "img",
  "image/gif": "img",
};

/**
 * HTTP GET entrypoint cho Web App (/exec).
 * Trả về JSON cùng cấu trúc với assets/js/data-schema.js.
 */
function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    var wantRefresh = params.refresh === "1" || params.refresh === "true";

    if (wantRefresh) {
      if (!canRefreshNow_(params.token)) {
        // Không làm lỗi khách xem; trả cache hiện có nếu bị giới hạn refresh
        var cachedFallback = readChunkedCache_();
        if (cachedFallback) {
          return createJsonResponse_(cachedFallback);
        }
      } else {
        var fresh = buildAndCacheEvidenceData();
        return createJsonResponse_(fresh);
      }
    }

    var cached = readChunkedCache_();
    if (cached) {
      return createJsonResponse_(cached);
    }

    var payload = buildAndCacheEvidenceData();
    return createJsonResponse_(payload);
  } catch (err) {
    console.error("doGet error:", err);
    return createJsonResponse_({
      error: true,
      message: "Không thể đọc dữ liệu minh chứng từ Google Drive.",
      updatedAt: "",
      sections: createEmptySections_(),
    });
  }
}

/**
 * Quét Google Drive và lưu JSON vào CacheService (có Lock chống chạy chồng chéo).
 * Nên gắn hàm này vào Time-driven Trigger mỗi 10-15 phút để web tải tức thì.
 */
function buildAndCacheEvidenceData() {
  var lock = LockService.getScriptLock();
  var acquired = lock.tryLock(25000);
  if (!acquired) {
    var existing = readChunkedCache_();
    if (existing) return existing;
    throw new Error("Hệ thống đang đồng bộ dữ liệu, vui lòng thử lại sau ít giây.");
  }

  try {
    var rootId = getRootFolderId_();
    if (!rootId) {
      throw new Error(
        "Chưa cấu hình ROOT_FOLDER_ID trong Project Settings -> Script Properties."
      );
    }

    var rootFolder = DriveApp.getFolderById(rootId);
    var data = scanRootFolder_(rootFolder);
    var json = JSON.stringify(data);
    writeChunkedCache_(json, getCacheTtlSec_());
    return json;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Xóa toàn bộ cache hiện tại (chạy thủ công khi cần cập nhật ngay).
 */
function clearEvidenceCache() {
  var cache = CacheService.getScriptCache();
  var metaRaw = cache.get(CACHE_META_KEY);
  var keysToRemove = [CACHE_META_KEY, CACHE_REFRESH_COOLDOWN_KEY];

  if (metaRaw) {
    try {
      var meta = JSON.parse(metaRaw);
      var count = Number(meta.chunks) || 0;
      for (var i = 0; i < count; i++) {
        keysToRemove.push(CACHE_PREFIX + "CHUNK_" + i);
      }
    } catch (err) {
      console.warn("clearEvidenceCache parse meta error:", err);
    }
  }

  cache.removeAll(keysToRemove);
  Logger.log("Đã xóa cache (" + keysToRemove.length + " key).");
}

/**
 * Tạo sẵn cấu trúc 5 thư mục cấp 1 trống trong thư mục gốc (chạy 1 lần nếu Drive chưa có).
 * Không tạo trùng nếu thư mục đã tồn tại.
 */
function createStarterFolders() {
  var rootId = getRootFolderId_();
  if (!rootId) {
    throw new Error("Hãy đặt ROOT_FOLDER_ID trong Script Properties trước khi chạy hàm này.");
  }
  var root = DriveApp.getFolderById(rootId);
  var targets = [
    "Báo cáo TĐG",
    "Tiêu chuẩn 1",
    "Tiêu chuẩn 2",
    "Tiêu chuẩn 3",
    "Tiêu chuẩn 4",
  ];

  var existing = {};
  var iter = root.getFolders();
  while (iter.hasNext()) {
    var folder = iter.next();
    if (folder.isTrashed()) continue;
    var sectionId = detectSectionId_(folder.getName());
    if (sectionId) existing[sectionId] = folder.getName();
  }

  targets.forEach(function (name) {
    var id = detectSectionId_(name);
    if (existing[id]) {
      Logger.log("Đã có thư mục cho " + id + ": " + existing[id]);
    } else {
      root.createFolder(name);
      Logger.log("Đã tạo thư mục: " + name);
    }
  });
}

/**
 * Hàm kiểm tra nhanh cấu hình & quyền truy cập Drive trong trình soạn thảo Apps Script.
 */
function testSetup() {
  var json = buildAndCacheEvidenceData();
  var parsed = JSON.parse(json);
  var summary = {
    updatedAt: parsed.updatedAt,
    BC_files: parsed.sections.BC.files.length,
    TC1_items: parsed.sections.TC1.items.length,
    TC2_items: parsed.sections.TC2.items.length,
    TC3_items: parsed.sections.TC3.items.length,
    TC4_items: parsed.sections.TC4.items.length,
    jsonBytes: json.length,
  };
  Logger.log("Kiểm tra thành công: " + JSON.stringify(summary, null, 2));
  return summary;
}

/* ==========================================================================
   Quét cây thư mục Google Drive
   ========================================================================== */

function createEmptySections_() {
  return {
    BC: { folderUrl: "", files: [] },
    TC1: { folderUrl: "", items: [] },
    TC2: { folderUrl: "", items: [] },
    TC3: { folderUrl: "", items: [] },
    TC4: { folderUrl: "", items: [] },
  };
}

function scanRootFolder_(rootFolder) {
  var sections = createEmptySections_();
  var folderIter = rootFolder.getFolders();

  while (folderIter.hasNext()) {
    var folder = folderIter.next();
    if (folder.isTrashed()) continue;

    var name = folder.getName();
    if (isHiddenName_(name)) continue;

    var sectionId = detectSectionId_(name);
    if (!sectionId) continue;

    sections[sectionId].folderUrl = safeDriveUrl_(folder.getUrl());

    if (sectionId === "BC") {
      sections.BC.files = collectFilesFromFolder_(folder, true);
    } else {
      sections[sectionId].items = collectStandardItems_(folder);
    }
  }

  return {
    updatedAt: formatDate_(new Date()),
    sections: sections,
  };
}

/**
 * Quét 1 Tiêu chuẩn:
 *   - Hỗ trợ cấu trúc 2 tầng: Tiêu chuẩn / Tiêu chí X.Y / MC.X.Y.ZZ / tệp
 *   - Hỗ trợ cấu trúc 1 tầng: Tiêu chuẩn / MC.X.Y.ZZ / tệp
 *   - Nếu có tệp đặt trực tiếp trong Tiêu chí hoặc Tiêu chuẩn sẽ gom gọn vào mục tương ứng
 */
function collectStandardItems_(standardFolder) {
  var items = [];
  var seenCode = {};

  var childIter = standardFolder.getFolders();
  while (childIter.hasNext()) {
    var child = childIter.next();
    if (child.isTrashed()) continue;
    var childName = child.getName().trim();
    if (isHiddenName_(childName)) continue;

    // Trường hợp 1: thư mục con trực tiếp là mã minh chứng (MC.x.x.xx ...)
    var directEvidence = parseEvidenceFolderName_(childName);
    if (directEvidence.code) {
      pushUniqueItem_(items, seenCode, {
        code: directEvidence.code,
        criterion: "",
        title: directEvidence.title,
        folderUrl: safeDriveUrl_(child.getUrl()),
        storageType: detectStorageType_(childName),
        files: collectFilesFromFolder_(child, true),
      });
      continue;
    }

    // Trường hợp 2: thư mục con là Tiêu chí (Tiêu chí 1.1 ...)
    var subFolders = [];
    var subIter = child.getFolders();
    while (subIter.hasNext()) {
      var sub = subIter.next();
      if (!sub.isTrashed() && !isHiddenName_(sub.getName())) {
        subFolders.push(sub);
      }
    }

    if (subFolders.length > 0) {
      subFolders.forEach(function (mcFolder) {
        var mcName = mcFolder.getName().trim();
        var parsed = parseEvidenceFolderName_(mcName);
        pushUniqueItem_(items, seenCode, {
          code: parsed.code,
          criterion: childName,
          title: parsed.title || mcName,
          folderUrl: safeDriveUrl_(mcFolder.getUrl()),
          storageType: detectStorageType_(mcName),
          files: collectFilesFromFolder_(mcFolder, true),
        });
      });
    }

    // Nếu có tệp thả thẳng trong thư mục Tiêu chí (chưa chia thư mục MC)
    var looseFiles = collectFilesFromFolder_(child, false);
    if (looseFiles.length > 0) {
      pushUniqueItem_(items, seenCode, {
        code: "",
        criterion: childName,
        title: "Tệp trực tiếp trong thư mục tiêu chí",
        folderUrl: safeDriveUrl_(child.getUrl()),
        storageType: detectStorageType_(childName),
        files: looseFiles,
      });
    }
  }

  // Sắp xếp ổn định theo tiêu chí -> mã minh chứng
  items.sort(function (a, b) {
    var c = (a.criterion || "").localeCompare(b.criterion || "", "vi", { numeric: true });
    if (c !== 0) return c;
    return (a.code || a.title).localeCompare(b.code || b.title, "vi", { numeric: true });
  });

  return items;
}

function pushUniqueItem_(list, seenMap, item) {
  var key = item.code
    ? "code:" + item.code.toUpperCase()
    : "path:" + normalizeText_(item.criterion + "|" + item.title);
  if (seenMap[key]) {
    // Gộp tệp nếu có 2 thư mục cùng mã thay vì mất dữ liệu
    var target = seenMap[key];
    var fileIds = {};
    target.files.forEach(function (f) { fileIds[f.id] = true; });
    item.files.forEach(function (f) {
      if (!fileIds[f.id]) {
        target.files.push(f);
        fileIds[f.id] = true;
      }
    });
    return;
  }
  seenMap[key] = item;
  list.push(item);
}

/**
 * Thu thập tệp trong thư mục (chỉ quét đệ quy khi recursive=true).
 */
function collectFilesFromFolder_(folder, recursive) {
  var result = [];
  var seenIds = {};

  function walk_(currentFolder) {
    var fileIter = currentFolder.getFiles();
    while (fileIter.hasNext()) {
      var file = fileIter.next();
      if (file.isTrashed()) continue;

      var id = file.getId();
      if (seenIds[id]) continue;

      var name = file.getName();
      if (isHiddenName_(name)) continue;

      seenIds[id] = true;
      result.push({
        id: id,
        name: name.trim(),
        url: safeDriveUrl_(file.getUrl()),
        fileType: detectFileType_(name, file.getMimeType()),
        updatedAt: formatDate_(file.getLastUpdated()),
      });
    }

    if (!recursive) return;
    var subIter = currentFolder.getFolders();
    while (subIter.hasNext()) {
      var sub = subIter.next();
      if (sub.isTrashed() || isHiddenName_(sub.getName())) continue;
      walk_(sub);
    }
  }

  walk_(folder);
  result.sort(function (a, b) {
    return a.name.localeCompare(b.name, "vi", { numeric: true });
  });
  return result;
}

/* ==========================================================================
   Nhận diện tên thư mục, mã minh chứng, loại tệp & lưu trữ
   ========================================================================== */

function detectSectionId_(rawName) {
  var norm = normalizeText_(rawName);
  if (!norm) return "";

  if (
    norm === "bc" ||
    norm.indexOf("bao cao") !== -1 ||
    norm.indexOf("tu danh gia") !== -1 ||
    norm.indexOf("tdg") !== -1
  ) {
    return "BC";
  }

  var match = norm.match(/^(?:tieu\s*chuan|tc)\s*([1-4])\b/);
  if (match) {
    return "TC" + match[1];
  }

  var prefixMatch = norm.match(/^([1-4])\s*[.\-–:]/);
  if (prefixMatch) {
    return "TC" + prefixMatch[1];
  }

  return "";
}

function parseEvidenceFolderName_(rawName) {
  var cleaned = String(rawName || "").trim();
  var match = cleaned.match(/^(MC\s*\.\s*\d+\s*\.\s*\d+\s*\.\s*\d+)\s*[-–:.]?\s*(.*)$/i);
  if (!match) {
    return { code: "", title: cleaned };
  }
  return {
    code: match[1].replace(/\s+/g, "").toUpperCase(),
    title: match[2].trim(),
  };
}

function detectStorageType_(rawName) {
  var norm = normalizeText_(rawName);
  for (var i = 0; i < PAPER_KEYWORDS.length; i++) {
    if (norm.indexOf(PAPER_KEYWORDS[i]) !== -1) {
      return "paper";
    }
  }
  return "digital";
}

function detectFileType_(fileName, mimeType) {
  if (mimeType && MIME_EXT_MAP[mimeType]) {
    return MIME_EXT_MAP[mimeType];
  }
  var lower = String(fileName || "").toLowerCase();
  var dot = lower.lastIndexOf(".");
  if (dot !== -1 && dot < lower.length - 1) {
    return lower.slice(dot + 1);
  }
  return "file";
}

function isHiddenName_(name) {
  var trimmed = String(name || "").trim();
  return !trimmed || trimmed.charAt(0) === "." || trimmed.indexOf("~$") === 0;
}

function normalizeText_(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function safeDriveUrl_(url) {
  var s = String(url || "").trim();
  return s.indexOf("https://") === 0 ? s : "";
}

function formatDate_(dateObj) {
  if (!dateObj || !(dateObj instanceof Date) || isNaN(dateObj.getTime())) {
    return "";
  }
  return Utilities.formatDate(dateObj, TIMEZONE, "dd/MM/yyyy");
}

/* ==========================================================================
   Chunked CacheService & kiểm soát refresh
   ========================================================================== */

function writeChunkedCache_(jsonString, ttlSec) {
  var cache = CacheService.getScriptCache();
  var total = Math.ceil(jsonString.length / CHUNK_SIZE);
  var payload = {};
  for (var i = 0; i < total; i++) {
    var start = i * CHUNK_SIZE;
    payload[CACHE_PREFIX + "CHUNK_" + i] = jsonString.slice(start, start + CHUNK_SIZE);
  }
  payload[CACHE_META_KEY] = JSON.stringify({
    chunks: total,
    savedAt: Date.now(),
  });
  cache.putAll(payload, ttlSec);
}

function readChunkedCache_() {
  var cache = CacheService.getScriptCache();
  var metaRaw = cache.get(CACHE_META_KEY);
  if (!metaRaw) return null;

  var meta;
  try {
    meta = JSON.parse(metaRaw);
  } catch (err) {
    return null;
  }

  var count = Number(meta.chunks) || 0;
  if (count <= 0) return null;

  var keys = [];
  for (var i = 0; i < count; i++) {
    keys.push(CACHE_PREFIX + "CHUNK_" + i);
  }

  var map = cache.getAll(keys);
  var parts = [];
  for (var j = 0; j < count; j++) {
    var piece = map[keys[j]];
    if (typeof piece !== "string") {
      // Mất bất kỳ mảnh nào -> coi như cache miss để đảm bảo toàn vẹn dữ liệu
      return null;
    }
    parts.push(piece);
  }
  return parts.join("");
}

function canRefreshNow_(providedToken) {
  var props = PropertiesService.getScriptProperties();
  var requiredToken = props.getProperty("REFRESH_TOKEN");

  if (requiredToken && String(requiredToken).trim().length > 0) {
    return timingSafeEqual_(String(providedToken || ""), String(requiredToken));
  }

  var cache = CacheService.getScriptCache();
  if (cache.get(CACHE_REFRESH_COOLDOWN_KEY)) {
    return false;
  }
  cache.put(CACHE_REFRESH_COOLDOWN_KEY, "1", REFRESH_COOLDOWN_SEC);
  return true;
}

function timingSafeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function getRootFolderId_() {
  var fromProps = PropertiesService.getScriptProperties().getProperty("ROOT_FOLDER_ID");
  return String(fromProps || DEFAULT_ROOT_FOLDER_ID || "").trim();
}

function getCacheTtlSec_() {
  var raw = Number(PropertiesService.getScriptProperties().getProperty("CACHE_TTL_SEC"));
  if (!isNaN(raw) && raw >= 60 && raw <= 21600) {
    return Math.floor(raw);
  }
  return DEFAULT_CACHE_TTL_SEC;
}

function createJsonResponse_(payload) {
  var text = typeof payload === "string" ? payload : JSON.stringify(payload);
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
}
