import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const { APP_CONFIG } = require(path.join(rootDir, "assets/js/config.js"));
const { EvidenceSchema } = require(path.join(rootDir, "assets/js/data-schema.js"));

// 1. Bảo mật URL
assert.equal(EvidenceSchema.sanitizeHttpsUrl("javascript:alert(1)"), "");
assert.equal(EvidenceSchema.sanitizeHttpsUrl("data:text/html,<script>alert(1)</script>"), "");
assert.equal(EvidenceSchema.sanitizeHttpsUrl("http://drive.google.com/file/d/123"), "");
assert.equal(EvidenceSchema.sanitizeHttpsUrl("https://user:pass@drive.google.com/file/d/123"), "");
assert.equal(
  EvidenceSchema.sanitizeHttpsUrl("https://drive.google.com/file/d/123/view", ["drive.google.com"]),
  "https://drive.google.com/file/d/123/view"
);
assert.equal(
  EvidenceSchema.sanitizeHttpsUrl("https://evil.example/fake", ["drive.google.com"]),
  ""
);
assert.equal(
  EvidenceSchema.sanitizeHttpsUrl("https://docs.google.com/document/d/abc/edit", ["drive.google.com", "docs.google.com"]),
  "https://docs.google.com/document/d/abc/edit"
);

// 2. Chuẩn hóa tìm kiếm tiếng Việt không dấu
assert.equal(EvidenceSchema.normalizeSearchText("Trường PTDTNT THPT Lào Cai"), "truong ptdtnt thpt lao cai");
assert.equal(EvidenceSchema.normalizeSearchText("Đánh giá & Cải tiến"), "danh gia & cai tien");
assert.equal(EvidenceSchema.normalizeSearchText("  MC.1.3.08   "), "mc.1.3.08");

// 3. Phân loại nhãn tệp & định dạng ngày
assert.equal(EvidenceSchema.resolveFileBadge("Bao_cao_TDG.pdf"), "PDF");
assert.equal(EvidenceSchema.resolveFileBadge("Ke_hoach.DOCX"), "DOC");
assert.equal(EvidenceSchema.resolveFileBadge("Thong_ke.xlsx"), "XLS");
assert.equal(EvidenceSchema.resolveFileBadge("Bieu_do.png"), "IMG");
assert.equal(EvidenceSchema.resolveFileBadge("Slide.pptx"), "PPT");
assert.equal(EvidenceSchema.resolveFileBadge("Archive.rar"), "FILE");
assert.equal(EvidenceSchema.formatDateSafe("2026-12-21T03:00:00Z"), "21/12/2026");
assert.equal(EvidenceSchema.formatDateSafe("17/12/2026"), "17/12/2026");
assert.equal(EvidenceSchema.formatDateSafe("not-a-date"), "");

// 4. Kiểm tra toàn vẹn dataset, chống trùng lặp & đóng băng bất biến
const sampleRaw = {
  updatedAt: "2026-12-21",
  sections: {
    BC: {
      folderUrl: "https://drive.google.com/drive/folders/bc-root",
      files: [
        { id: "f1", name: "Báo cáo TĐG 2026.pdf", url: "https://drive.google.com/file/d/f1/view", updatedAt: "2026-12-20" },
        { id: "f1", name: "Báo cáo TĐG 2026.pdf", url: "https://drive.google.com/file/d/f1/view", updatedAt: "2026-12-20" },
        { id: "bad-url", name: "Tệp nguy hiểm.pdf", url: "javascript:alert(1)" },
        { id: "no-name", name: "" },
      ],
    },
    TC1: {
      folderUrl: "http://insecure.example/folder",
      items: [
        {
          code: "mc.1.1.01",
          criterion: "Tiêu chí 1.1. Tầm nhìn, sứ mạng",
          title: "Kế hoạch chiến lược",
          folderUrl: "https://drive.google.com/drive/folders/tc1-1",
          files: [
            { id: "a1", name: "KH 2025-2030.pdf", url: "https://drive.google.com/file/d/a1/view", updatedAt: "2026-12-10" },
          ],
        },
        {
          code: "MC.1.1.01",
          criterion: "Tiêu chí 1.1. Trùng mã",
          title: "Bản trùng",
          files: [],
        },
        {
          code: "MC.1.1.02",
          criterion: "Tiêu chí 1.1. Tầm nhìn, sứ mạng",
          title: "Hồ sơ giấy",
          storageType: "paper",
          files: [],
        },
      ],
    },
  },
};

const normalized = EvidenceSchema.validateAndNormalizeDataset(sampleRaw, {
  sectionOrder: APP_CONFIG.sectionOrder,
  allowedLinkHosts: ["drive.google.com", "docs.google.com"],
});

assert.equal(Object.isFrozen(normalized), true);
assert.equal(Object.isFrozen(normalized.sections.TC1.items), true);
assert.equal(normalized.updatedAt, "21/12/2026");
assert.equal(normalized.sections.BC.files.length, 2); // f1 (loại trùng) + bad-url (đã strip URL về "")
assert.equal(normalized.sections.BC.files.find((f) => f.id === "bad-url").url, "");
assert.equal(normalized.sections.TC1.folderUrl, ""); // http bị chặn
assert.equal(normalized.sections.TC1.items.length, 2); // MC.1.1.01 trùng mã bị loại
assert.equal(normalized.sections.TC1.items[0].code, "MC.1.1.01"); // chuẩn hóa in hoa
assert.ok(normalized.warnings.length >= 4);

const stats = EvidenceSchema.computeStats(Object.values(normalized.sections));
assert.deepEqual(stats, { totalCodes: 2, filledCodes: 1, totalFiles: 3 });

// 5. Quét bảo mật tĩnh toàn bộ JS frontend
const jsDir = path.join(rootDir, "assets/js");
const forbiddenPatterns = [
  { regex: /\.innerHTML\s*=/, label: "innerHTML assignment" },
  { regex: /\.outerHTML\s*=/, label: "outerHTML assignment" },
  { regex: /\bdocument\.write\s*\(/, label: "document.write" },
  { regex: /\beval\s*\(/, label: "eval()" },
  { regex: /\bnew\s+Function\s*\(/, label: "new Function()" },
];

for (const fileName of fs.readdirSync(jsDir)) {
  if (!fileName.endsWith(".js")) continue;
  const content = fs.readFileSync(path.join(jsDir, fileName), "utf8");
  for (const rule of forbiddenPatterns) {
    assert.equal(rule.regex.test(content), false, `Phát hiện ${rule.label} trong ${fileName}`);
  }
}

console.log("PASS: Toàn bộ kiểm thử schema, bảo mật URL, tiếng Việt, chống trùng lặp và quét tĩnh đều đạt.");
