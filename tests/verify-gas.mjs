import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const gasSource = fs.readFileSync(path.join(rootDir, "backend/google-apps-script/Code.gs"), "utf8");

// Mock tối giản các dịch vụ Apps Script
function createMockCache() {
  const store = new Map();
  return {
    _store: store,
    get: (k) => (store.has(k) ? store.get(k) : null),
    put: (k, v) => { store.set(k, String(v)); },
    getAll: (keys) => {
      const out = {};
      for (const k of keys) {
        if (store.has(k)) out[k] = store.get(k);
      }
      return out;
    },
    putAll: (obj) => {
      for (const [k, v] of Object.entries(obj)) store.set(k, String(v));
    },
    removeAll: (keys) => {
      for (const k of keys) store.delete(k);
    },
  };
}

function makeIterator(arr) {
  let i = 0;
  return {
    hasNext: () => i < arr.length,
    next: () => arr[i++],
  };
}

function makeFile({ id, name, url, mimeType = "application/pdf", trashed = false, updated = new Date("2026-12-20T05:00:00Z") }) {
  return {
    getId: () => id,
    getName: () => name,
    getUrl: () => url,
    getMimeType: () => mimeType,
    isTrashed: () => trashed,
    getLastUpdated: () => updated,
  };
}

function makeFolder({ name, url, folders = [], files = [], trashed = false }) {
  return {
    getName: () => name,
    getUrl: () => url,
    isTrashed: () => trashed,
    getFolders: () => makeIterator(folders),
    getFiles: () => makeIterator(files),
  };
}

const mockCache = createMockCache();
const mockProps = new Map([["ROOT_FOLDER_ID", "root-123"]]);

const sandbox = {
  console,
  Logger: { log: () => {} },
  Date,
  Math,
  JSON,
  Number,
  String,
  Array,
  Object,
  RegExp,
  Error,
  Utilities: {
    formatDate: (d) => {
      const dd = String(d.getUTCDate()).padStart(2, "0");
      const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
      const yyyy = d.getUTCFullYear();
      return `${dd}/${mm}/${yyyy}`;
    },
  },
  CacheService: { getScriptCache: () => mockCache },
  PropertiesService: {
    getScriptProperties: () => ({
      getProperty: (k) => (mockProps.has(k) ? mockProps.get(k) : null),
    }),
  },
  LockService: {
    getScriptLock: () => ({
      tryLock: () => true,
      releaseLock: () => {},
    }),
  },
  ContentService: {
    MimeType: { JSON: "JSON" },
    createTextOutput: (text) => ({
      _text: text,
      setMimeType(type) {
        this._type = type;
        return this;
      },
    }),
  },
  DriveApp: {
    getFolderById: () => {
      throw new Error("Mocked in individual tests");
    },
  },
};

vm.createContext(sandbox);
vm.runInContext(gasSource, sandbox, { filename: "Code.gs" });

// 1. Test detectSectionId_
assert.equal(sandbox.detectSectionId_("Báo cáo TĐG"), "BC");
assert.equal(sandbox.detectSectionId_("Bao cao tu danh gia"), "BC");
assert.equal(sandbox.detectSectionId_("BC"), "BC");
assert.equal(sandbox.detectSectionId_("Tiêu chuẩn 1"), "TC1");
assert.equal(sandbox.detectSectionId_("TC 2 - Phát triển đội ngũ"), "TC2");
assert.equal(sandbox.detectSectionId_("3. Chương trình"), "TC3");
assert.equal(sandbox.detectSectionId_("Tiêu chuẩn 4. Điều kiện GD"), "TC4");
assert.equal(sandbox.detectSectionId_("Tài liệu nháp khác"), "");

// 2. Test parseEvidenceFolderName_ & storageType
const p1 = sandbox.parseEvidenceFolderName_("mc.1.1.01 - Kế hoạch chiến lược");
assert.equal(p1.code, "MC.1.1.01");
assert.equal(p1.title, "Kế hoạch chiến lược");
const p2 = sandbox.parseEvidenceFolderName_("Hình ảnh CSVC");
assert.equal(p2.code, "");
assert.equal(p2.title, "Hình ảnh CSVC");
assert.equal(sandbox.detectStorageType_("MC.1.2.08 Sổ họp - hồ sơ giấy"), "paper");
assert.equal(sandbox.detectStorageType_("MC.1.2.01 Sơ đồ tổ chức"), "digital");

// 3. Test chunked cache với chuỗi tiếng Việt lớn (> 120KB UTF-8)
const bigPayload = JSON.stringify({
  items: Array.from({ length: 900 }, (_, idx) => ({
    id: `f-${idx}`,
    name: `Báo cáo minh chứng tự đánh giá năm học 2025-2026 số ${idx}.pdf`,
    url: `https://drive.google.com/file/d/id-${idx}/view`,
  })),
});
assert.ok(Buffer.byteLength(bigPayload, "utf8") > 120000);
sandbox.writeChunkedCache_(bigPayload, 600);
assert.equal(sandbox.readChunkedCache_(), bigPayload);
// Xác minh mỗi mảnh đều nhỏ hơn giới hạn 100KB của CacheService
for (const [k, v] of mockCache._store.entries()) {
  assert.ok(Buffer.byteLength(v, "utf8") < 100000, `Chunk ${k} vượt quá 100KB UTF-8!`);
}
// Giả lập mất 1 mảnh -> cache miss an toàn
mockCache._store.delete("PTDTNT_MC_V1_CHUNK_0");
assert.equal(sandbox.readChunkedCache_(), null);

// 4. Test scanRootFolder_ với cấu trúc Drive thực tế + dữ liệu bẩn/bị xóa/ẩn
const mockRoot = makeFolder({
  name: "Root",
  url: "https://drive.google.com/drive/folders/root",
  folders: [
    makeFolder({
      name: "Báo cáo TĐG",
      url: "https://drive.google.com/drive/folders/bc",
      files: [
        makeFile({ id: "bc1", name: "Báo cáo TĐG 2026.pdf", url: "https://drive.google.com/file/d/bc1/view" }),
        makeFile({ id: "bc-trash", name: "Đã xóa.pdf", url: "https://drive.google.com/file/d/x/view", trashed: true }),
        makeFile({ id: "bc-tmp", name: "~$temp.docx", url: "https://drive.google.com/file/d/y/view" }),
      ],
    }),
    makeFolder({
      name: "Tiêu chuẩn 1",
      url: "https://drive.google.com/drive/folders/tc1",
      folders: [
        makeFolder({
          name: "Tiêu chí 1.1. Tầm nhìn",
          url: "https://drive.google.com/drive/folders/tc1-1",
          folders: [
            makeFolder({
              name: "MC.1.1.01 Kế hoạch chiến lược",
              url: "https://drive.google.com/drive/folders/mc1101",
              files: [
                makeFile({ id: "f1", name: "KH 2025.pdf", url: "https://drive.google.com/file/d/f1/view" }),
                makeFile({ id: "f1", name: "KH 2025.pdf", url: "https://drive.google.com/file/d/f1/view" }), // trùng ID
              ],
            }),
            makeFolder({
              name: "MC.1.1.02 Biên bản họp - hồ sơ giấy",
              url: "https://drive.google.com/drive/folders/mc1102",
            }),
          ],
          files: [
            makeFile({ id: "loose1", name: "Tep_nam_ngoai.docx", url: "https://drive.google.com/file/d/loose1/view", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }),
          ],
        }),
      ],
    }),
    makeFolder({
      name: "Tiêu chuẩn 2",
      url: "https://drive.google.com/drive/folders/tc2",
      folders: [
        makeFolder({
          name: "MC.2.1.01 Hồ sơ CBQL",
          url: "https://drive.google.com/drive/folders/mc2101",
          files: [
            makeFile({ id: "f2", name: "Bang_tong_hop.xlsx", url: "https://drive.google.com/file/d/f2/view", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
          ],
        }),
      ],
    }),
    makeFolder({
      name: "Thư mục rác",
      url: "https://drive.google.com/drive/folders/trash",
      trashed: true,
    }),
  ],
});

sandbox.DriveApp.getFolderById = () => mockRoot;
const scanned = JSON.parse(sandbox.buildAndCacheEvidenceData());
assert.equal(scanned.sections.BC.files.length, 1);
assert.equal(scanned.sections.TC1.items.length, 3); // MC.1.1.01, MC.1.1.02, tệp trực tiếp trong Tiêu chí 1.1
assert.equal(scanned.sections.TC1.items[0].files.length, 1); // đã lọc trùng ID
assert.equal(scanned.sections.TC1.items[1].storageType, "paper");
assert.equal(scanned.sections.TC1.items[2].files[0].fileType, "doc");
assert.equal(scanned.sections.TC2.items.length, 1);
assert.equal(scanned.sections.TC2.items[0].files[0].fileType, "xls");

// 5. Test doGet trả JSON từ cache & kiểm soát refresh token
const out1 = sandbox.doGet({});
assert.equal(JSON.parse(out1._text).sections.BC.files.length, 1);
mockProps.set("REFRESH_TOKEN", "secret-token-123");
assert.equal(sandbox.canRefreshNow_("wrong-token"), false);
assert.equal(sandbox.canRefreshNow_("secret-token-123"), true);

console.log("PASS: Toàn bộ kiểm thử Google Apps Script (parse, chunked cache UTF-8, lọc trùng/rác, token) đều đạt.");
