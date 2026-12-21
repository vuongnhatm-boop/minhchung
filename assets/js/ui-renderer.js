/**
 * Lớp render giao diện an toàn.
 * Tuyệt đối không sử dụng innerHTML để tránh mọi rủi ro XSS khi nối dữ liệu ngoài.
 */
(function (global) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  function createEl(tag, options = {}) {
    const el = document.createElement(tag);
    if (options.className) el.className = options.className;
    if (options.text !== undefined) el.textContent = String(options.text);
    if (options.attrs) {
      for (const [key, value] of Object.entries(options.attrs)) {
        if (value !== undefined && value !== null && value !== false) {
          el.setAttribute(key, value === true ? "" : String(value));
        }
      }
    }
    return el;
  }

  function createSvgIcon(paths, size = 18, strokeWidth = 2) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", String(strokeWidth));
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    for (const def of paths) {
      const node = document.createElementNS(SVG_NS, def.tag);
      for (const [k, v] of Object.entries(def.attrs)) {
        node.setAttribute(k, String(v));
      }
      svg.appendChild(node);
    }
    return svg;
  }

  function createFolderIcon(size = 18) {
    return createSvgIcon(
      [
        {
          tag: "path",
          attrs: {
            d: "M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z",
          },
        },
      ],
      size
    );
  }

  function createSearchEmptyIcon(size = 24) {
    return createSvgIcon(
      [
        { tag: "circle", attrs: { cx: 11, cy: 11, r: 8 } },
        { tag: "line", attrs: { x1: 21, y1: 21, x2: 16.65, y2: 16.65 } },
      ],
      size
    );
  }

  function createAlertIcon(size = 24) {
    return createSvgIcon(
      [
        { tag: "circle", attrs: { cx: 12, cy: 12, r: 10 } },
        { tag: "line", attrs: { x1: 12, y1: 8, x2: 12, y2: 12 } },
        { tag: "line", attrs: { x1: 12, y1: 16, x2: 12.01, y2: 16 } },
      ],
      size
    );
  }

  function renderNavTabs(container, tabs, activeTabId, onSelect) {
    const fragment = document.createDocumentFragment();
    for (const tab of tabs) {
      const isActive = tab.id === activeTabId;
      const btn = createEl("button", {
        className: isActive ? "nav-btn is-active" : "nav-btn",
        text: tab.label,
        attrs: {
          type: "button",
          role: "tab",
          "aria-selected": isActive ? "true" : "false",
          "data-tab-id": tab.id,
        },
      });
      btn.addEventListener("click", () => onSelect(tab.id));
      fragment.appendChild(btn);
    }
    container.replaceChildren(fragment);
  }

  function updateNavTabState(container, activeTabId) {
    const buttons = container.querySelectorAll(".nav-btn");
    for (const btn of buttons) {
      const isActive = btn.getAttribute("data-tab-id") === activeTabId;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-selected", isActive ? "true" : "false");
    }
  }

  function createFileRow(file) {
    const hasSafeUrl = Boolean(file.url);
    const row = hasSafeUrl
      ? createEl("a", {
          className: "file-row",
          attrs: {
            href: file.url,
            target: "_blank",
            rel: "noopener noreferrer",
          },
        })
      : createEl("div", {
          className: "file-row is-disabled",
          attrs: { title: "Tệp chưa có liên kết xem trực tuyến" },
        });

    const badge = createEl("span", {
      className: "file-badge",
      text: file.badge || "FILE",
      attrs: { "data-ext": file.badge || "FILE" },
    });

    const info = createEl("div", { className: "file-info" });
    info.appendChild(createEl("span", { className: "file-name", text: file.name }));
    const metaText = file.updatedAt ? `Cập nhật ${file.updatedAt}` : "Chưa có ngày cập nhật";
    info.appendChild(createEl("span", { className: "file-meta", text: metaText }));

    const arrow = createEl("span", {
      className: "file-arrow",
      text: hasSafeUrl ? "↗" : "—",
      attrs: { "aria-hidden": "true" },
    });

    row.append(badge, info, arrow);
    return row;
  }

  function createFolderButton(folderUrl, label, compact = false) {
    const className = compact ? "evidence-folder-link" : "folder-link-btn";
    if (folderUrl) {
      return createEl("a", {
        className,
        text: `${label} ↗`,
        attrs: {
          href: folderUrl,
          target: "_blank",
          rel: "noopener noreferrer",
        },
      });
    }
    return createEl("span", {
      className: compact ? `${className} is-disabled` : `${className} is-disabled`,
      text: compact ? "Chưa gắn thư mục" : "Chưa liên kết thư mục Drive",
      attrs: {
        role: "status",
        title: "Liên kết Google Drive sẽ hoạt động sau khi kết nối backend.",
      },
    });
  }

  function createEvidenceGroupElement(item) {
    const group = createEl("article", { className: "evidence-group" });
    const header = createEl("div", { className: "evidence-header" });

    const breadcrumb = createEl("div", { className: "evidence-breadcrumb" });
    breadcrumb.appendChild(createFolderIcon(16));
    const parts = [];
    if (item.criterion) parts.push(item.criterion);
    const codeAndTitle = [item.code, item.title].filter(Boolean).join(" ");
    if (codeAndTitle) parts.push(codeAndTitle);
    breadcrumb.appendChild(
      createEl("span", {
        className: "evidence-breadcrumb-text",
        text: parts.join(" › "),
        attrs: { title: parts.join(" › ") },
      })
    );

    if (item.storageType === "paper") {
      breadcrumb.appendChild(createEl("span", { className: "evidence-paper-tag", text: "Hồ sơ giấy" }));
    }

    header.appendChild(breadcrumb);
    if (item.folderUrl) {
      header.appendChild(createFolderButton(item.folderUrl, "Mở thư mục", true));
    }

    group.appendChild(header);

    if (item.files.length === 0) {
      group.appendChild(
        createEl("div", {
          className: "evidence-empty-note",
          text:
            item.storageType === "paper"
              ? "Hồ sơ lưu bản giấy tại trường — chưa tải bản số hóa."
              : "Chưa tải tệp lên cho mã này.",
        })
      );
    } else {
      const list = createEl("div", { className: "file-list" });
      for (const file of item.files) {
        list.appendChild(createFileRow(file));
      }
      group.appendChild(list);
    }

    return group;
  }

  function createEmptySectionState(sectionMeta, filterNote) {
    const box = createEl("div", { className: "empty-state" });
    const icon = createEl("div", { className: "empty-icon" });
    icon.appendChild(createFolderIcon(20));

    const body = createEl("div", { className: "empty-body" });
    body.appendChild(createEl("h3", { className: "empty-title", text: sectionMeta.emptyTitle }));
    body.appendChild(
      createEl("p", {
        className: "empty-desc",
        text: filterNote || sectionMeta.emptyDescription,
      })
    );

    box.append(icon, body);
    return box;
  }

  function buildSectionMetaLabel(section) {
    if (section.id === "BC") {
      return `${section.files.length} tệp báo cáo`;
    }
    const codeCount = section.items.length;
    const fileCount = section.items.reduce((sum, item) => sum + item.files.length, 0);
    return `${codeCount} mã minh chứng • ${fileCount} tệp minh chứng`;
  }

  function createSectionElement(section, meta, index) {
    const block = createEl("section", {
      className: "section-block",
      attrs: { "aria-labelledby": `heading-${section.id}` },
    });
    block.style.animationDelay = `${Math.min(index * 45, 200)}ms`;

    const header = createEl("div", { className: "section-header" });
    const headingGroup = createEl("div", { className: "section-heading-group" });
    headingGroup.appendChild(createEl("div", { className: "section-badge", text: meta.badge }));

    const titles = createEl("div", { className: "section-titles" });
    titles.appendChild(
      createEl("h2", {
        className: "section-title",
        text: meta.title,
        attrs: { id: `heading-${section.id}` },
      })
    );
    titles.appendChild(createEl("p", { className: "section-meta", text: buildSectionMetaLabel(section) }));
    headingGroup.appendChild(titles);

    header.appendChild(headingGroup);
    header.appendChild(createFolderButton(section.folderUrl, "Mở thư mục", false));

    const panel = createEl("div", { className: "section-panel" });

    if (section.id === "BC") {
      if (section.files.length === 0) {
        panel.appendChild(createEmptySectionState(meta));
      } else {
        const list = createEl("div", { className: "file-list" });
        for (const file of section.files) {
          list.appendChild(createFileRow(file));
        }
        panel.appendChild(list);
      }
    } else if (section.items.length === 0) {
      panel.appendChild(createEmptySectionState(meta));
    } else {
      for (const item of section.items) {
        panel.appendChild(createEvidenceGroupElement(item));
      }
    }

    block.append(header, panel);
    return block;
  }

  function renderSections(container, sections, sectionMetaMap) {
    const fragment = document.createDocumentFragment();
    sections.forEach((section, index) => {
      const meta = sectionMetaMap[section.id];
      if (!meta) return;
      fragment.appendChild(createSectionElement(section, meta, index));
    });
    container.replaceChildren(fragment);
  }

  function renderNoResultsState(container, query, hasActiveFilter, onReset) {
    const card = createEl("div", { className: "notice-card" });
    const icon = createEl("div", { className: "notice-icon" });
    icon.appendChild(createSearchEmptyIcon(24));

    const heading = createEl("h2", { text: "Không tìm thấy minh chứng phù hợp" });
    const descText = query
      ? `Không có mã minh chứng hoặc tệp nào khớp với từ khóa "${query}" trong bộ lọc hiện tại.`
      : "Hiện chưa có dữ liệu khớp với bộ lọc trạng thái đã chọn.";
    const desc = createEl("p", { text: descText });

    card.append(icon, heading, desc);

    if (hasActiveFilter) {
      const btn = createEl("button", {
        className: "action-btn",
        text: "Đặt lại bộ lọc",
        attrs: { type: "button" },
      });
      btn.addEventListener("click", onReset);
      card.appendChild(btn);
    }

    container.replaceChildren(card);
  }

  function renderLoadingSkeleton(container) {
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 3; i += 1) {
      const card = createEl("div", { className: "skeleton-card", attrs: { "aria-hidden": "true" } });
      card.appendChild(createEl("div", { className: "skeleton-line is-title" }));
      card.appendChild(createEl("div", { className: "skeleton-line is-full" }));
      card.appendChild(createEl("div", { className: "skeleton-line is-mid" }));
      fragment.appendChild(card);
    }
    container.replaceChildren(fragment);
  }

  function renderErrorState(container, message, onRetry) {
    const card = createEl("div", { className: "notice-card is-error", attrs: { role: "alert" } });
    const icon = createEl("div", { className: "notice-icon" });
    icon.appendChild(createAlertIcon(24));

    card.appendChild(icon);
    card.appendChild(createEl("h2", { text: "Không thể tải dữ liệu minh chứng" }));
    card.appendChild(createEl("p", { text: message || "Đã xảy ra lỗi không xác định. Vui lòng thử lại." }));

    const retryBtn = createEl("button", {
      className: "action-btn",
      text: "Thử lại",
      attrs: { type: "button" },
    });
    retryBtn.addEventListener("click", onRetry);
    card.appendChild(retryBtn);

    container.replaceChildren(card);
  }

  function showToast(toastRegion, message) {
    const toast = createEl("div", { className: "toast", text: message });
    toastRegion.replaceChildren(toast);

    setTimeout(() => {
      toast.classList.add("is-leaving");
      setTimeout(() => {
        if (toast.parentNode === toastRegion) {
          toast.remove();
        }
      }, 200);
    }, 2400);
  }

  global.UIRenderer = Object.freeze({
    renderNavTabs,
    updateNavTabState,
    renderSections,
    renderNoResultsState,
    renderLoadingSkeleton,
    renderErrorState,
    showToast,
  });
})(window);
