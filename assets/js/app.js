/**
 * Điều phối trạng thái ứng dụng Sidebar & Bento Dashboard.
 * Trường PTDTNT THPT Lào Cai
 */
(function (global) {
  "use strict";

  const config = global.APP_CONFIG;
  const schema = global.EvidenceSchema;
  const dataService = global.DataService;
  const ui = global.UIRenderer;

  const VALID_TABS = new Set(config.tabs.map((t) => t.id));
  const VALID_STATUS_FILTERS = new Set(["all", "filled", "missing"]);

  const state = {
    activeTab: "all",
    statusFilter: "all",
    searchQuery: "",
    dataset: null,
    isLoading: false,
    expandedKeys: new Set(),
  };

  const els = {};
  let searchTimerId = null;

  function cacheElements() {
    els.navTabs = document.getElementById("nav-tabs");
    els.searchInput = document.getElementById("search-input");
    els.searchBox = els.searchInput ? els.searchInput.closest(".search-box") : null;
    els.searchClearBtn = document.getElementById("search-clear-btn");
    els.statusFilters = document.getElementById("status-filters");
    els.sectionsContainer = document.getElementById("sections-container");
    els.statTotalCodes = document.getElementById("stat-total-codes");
    els.statFilledCodes = document.getElementById("stat-filled-codes");
    els.statMissingCodes = document.getElementById("stat-missing-codes");
    els.statTotalFiles = document.getElementById("stat-total-files");
    els.progressPct = document.getElementById("sidebar-progress-pct");
    els.progressBar = document.getElementById("sidebar-progress-bar");
    els.progressCaption = document.getElementById("sidebar-progress-caption");
    els.dataStatusPill = document.getElementById("data-status-pill");
    els.dataStatusText = document.getElementById("data-status-text");
    els.refreshBtn = document.getElementById("refresh-btn");
    els.footerUpdated = document.getElementById("footer-updated");
    els.backToTop = document.getElementById("back-to-top");
    els.toastRegion = document.getElementById("toast-region");
    els.brandLink = document.getElementById("brand-link");
  }

  function setStatusBadge(mode, text) {
    els.dataStatusPill.classList.remove("is-ready", "is-error");
    if (mode === "ready") els.dataStatusPill.classList.add("is-ready");
    if (mode === "error") els.dataStatusPill.classList.add("is-error");
    els.dataStatusText.textContent = text;
  }

  function readInitialTabFromHash() {
    const rawHash = global.location.hash.replace("#", "").trim();
    return VALID_TABS.has(rawHash) ? rawHash : "all";
  }

  function writeTabToHash(tabId) {
    const targetHash = tabId === "all" ? "" : `#${tabId}`;
    if (global.location.hash === targetHash) return;
    if (global.history && typeof global.history.replaceState === "function") {
      const nextUrl = `${global.location.pathname}${global.location.search}${targetHash}`;
      global.history.replaceState(null, "", nextUrl);
    }
  }

  function computeSidebarCounts() {
    const counts = { all: 0 };
    if (!state.dataset) {
      for (const id of config.sectionOrder) counts[id] = 0;
      return counts;
    }

    for (const id of config.sectionOrder) {
      const sec = state.dataset.sections[id];
      if (!sec) {
        counts[id] = 0;
        continue;
      }
      const fileCount =
        id === "BC"
          ? sec.files.length
          : sec.items.reduce((sum, item) => sum + item.files.length, 0);
      counts[id] = fileCount;
      counts.all += fileCount;
    }
    return counts;
  }

  function updateGlobalProgress() {
    if (!state.dataset) return;
    const allSections = config.sectionOrder.map((id) => state.dataset.sections[id]).filter(Boolean);
    const stats = schema.computeStats(allSections);
    const pct = stats.totalCodes > 0 ? Math.round((stats.filledCodes / stats.totalCodes) * 100) : 0;

    els.progressPct.textContent = `${pct}%`;
    els.progressBar.value = pct;
    els.progressBar.textContent = `${pct}%`;
    els.progressCaption.textContent = `${stats.filledCodes} / ${stats.totalCodes} mã minh chứng đã có tệp`;
  }

  function getFilteredSections() {
    if (!state.dataset) return [];
    const normalizedQuery = schema.normalizeSearchText(state.searchQuery);
    const hasQuery = normalizedQuery.length > 0;
    const isFilteredView = hasQuery || state.statusFilter !== "all";
    const targetIds = state.activeTab === "all" ? config.sectionOrder : [state.activeTab];

    const output = [];

    for (const sectionId of targetIds) {
      const rawSec = state.dataset.sections[sectionId];
      if (!rawSec) continue;

      if (sectionId === "BC") {
        let files = rawSec.files;
        if (hasQuery) {
          files = files.filter((file) => file.searchKey.includes(normalizedQuery));
        }
        if (state.statusFilter === "missing") {
          files = [];
        }
        if (isFilteredView && files.length === 0) {
          continue;
        }
        output.push({ id: "BC", folderUrl: rawSec.folderUrl, files, items: [] });
        continue;
      }

      let items = rawSec.items;
      if (state.statusFilter === "filled") {
        items = items.filter((item) => item.files.length > 0);
      } else if (state.statusFilter === "missing") {
        items = items.filter((item) => item.files.length === 0);
      }

      if (hasQuery) {
        items = items.filter((item) => {
          if (item.searchKey.includes(normalizedQuery)) return true;
          return item.files.some((file) => file.searchKey.includes(normalizedQuery));
        });
      }

      if (isFilteredView && items.length === 0) {
        continue;
      }

      output.push({ id: sectionId, folderUrl: rawSec.folderUrl, files: [], items });
    }

    return output;
  }

  function updateStats(sections) {
    const stats = schema.computeStats(sections);
    const missingCodes = Math.max(0, stats.totalCodes - stats.filledCodes);
    els.statTotalCodes.textContent = String(stats.totalCodes);
    els.statFilledCodes.textContent = String(stats.filledCodes);
    els.statMissingCodes.textContent = String(missingCodes);
    els.statTotalFiles.textContent = String(stats.totalFiles);
  }

  function updateSearchUi() {
    const hasText = els.searchInput.value.length > 0;
    els.searchClearBtn.hidden = !hasText;
    if (els.searchBox) {
      els.searchBox.classList.toggle("has-value", hasText);
    }
  }

  function toggleAccordionKey(key) {
    if (state.expandedKeys.has(key)) {
      state.expandedKeys.delete(key);
    } else {
      state.expandedKeys.add(key);
    }
    renderCurrentView();
  }

  function renderCurrentView() {
    if (!state.dataset) return;

    const filtered = getFilteredSections();
    updateStats(filtered);
    ui.updateNavTabState(els.navTabs, state.activeTab, computeSidebarCounts());

    const hasActiveFilter =
      state.searchQuery.trim().length > 0 ||
      state.statusFilter !== "all" ||
      state.activeTab !== "all";

    if (filtered.length === 0) {
      ui.renderNoResultsState(els.sectionsContainer, state.searchQuery.trim(), hasActiveFilter, resetAllFilters);
      return;
    }

    ui.renderSections(
      els.sectionsContainer,
      filtered,
      config.sections,
      state.expandedKeys,
      toggleAccordionKey
    );
  }

  function setActiveTab(tabId) {
    if (!VALID_TABS.has(tabId)) return;
    state.activeTab = tabId;
    writeTabToHash(tabId);
    renderCurrentView();
  }

  function setStatusFilter(filterId) {
    if (!VALID_STATUS_FILTERS.has(filterId)) return;
    state.statusFilter = filterId;
    const chips = els.statusFilters.querySelectorAll(".filter-chip");
    for (const chip of chips) {
      const isActive = chip.getAttribute("data-status-filter") === filterId;
      chip.classList.toggle("is-active", isActive);
      chip.setAttribute("aria-pressed", isActive ? "true" : "false");
    }
    renderCurrentView();
  }

  function resetAllFilters() {
    state.activeTab = "all";
    state.statusFilter = "all";
    state.searchQuery = "";
    els.searchInput.value = "";
    writeTabToHash("all");
    updateSearchUi();
    setStatusFilter("all");
  }

  async function loadAndRender(forceRefresh = false) {
    if (state.isLoading) return;
    state.isLoading = true;
    els.sectionsContainer.setAttribute("aria-busy", "true");
    els.refreshBtn.disabled = true;
    els.refreshBtn.classList.add("is-loading");

    if (forceRefresh || config.dataMode !== "empty") {
      ui.renderLoadingSkeleton(els.sectionsContainer);
    }

    try {
      const { dataset, source } = await dataService.loadDataset({ forceRefresh });
      state.dataset = dataset;

      const globalStats = schema.computeStats(
        config.sectionOrder.map((id) => dataset.sections[id]).filter(Boolean)
      );

      if (source === "empty" || (globalStats.totalCodes === 0 && globalStats.totalFiles === 0)) {
        setStatusBadge("info", "Chưa có dữ liệu tải lên");
        els.footerUpdated.textContent = "Trạng thái: Chưa có tệp hoặc báo cáo";
      } else {
        setStatusBadge("ready", "Đã đồng bộ dữ liệu");
        els.footerUpdated.textContent = dataset.updatedAt
          ? `Cập nhật gần nhất: ${dataset.updatedAt}`
          : "Dữ liệu đã đồng bộ";
      }

      updateGlobalProgress();
      renderCurrentView();

      if (forceRefresh) {
        ui.showToast(els.toastRegion, "Đã làm mới trạng thái dữ liệu.");
      }
    } catch (error) {
      setStatusBadge("error", "Lỗi kết nối dữ liệu");
      ui.renderErrorState(els.sectionsContainer, error.message, () => loadAndRender(true));
    } finally {
      state.isLoading = false;
      els.sectionsContainer.setAttribute("aria-busy", "false");
      els.refreshBtn.disabled = false;
      els.refreshBtn.classList.remove("is-loading");
    }
  }

  function bindEvents() {
    els.searchInput.addEventListener("input", () => {
      updateSearchUi();
      clearTimeout(searchTimerId);
      searchTimerId = setTimeout(() => {
        state.searchQuery = els.searchInput.value.slice(0, config.maxSearchLength);
        renderCurrentView();
      }, config.searchDebounceMs);
    });

    els.searchClearBtn.addEventListener("click", () => {
      els.searchInput.value = "";
      state.searchQuery = "";
      updateSearchUi();
      renderCurrentView();
      els.searchInput.focus();
    });

    els.statusFilters.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-status-filter]");
      if (!chip) return;
      setStatusFilter(chip.getAttribute("data-status-filter"));
    });

    els.refreshBtn.addEventListener("click", () => loadAndRender(true));

    els.brandLink.addEventListener("click", (event) => {
      event.preventDefault();
      global.scrollTo({ top: 0, behavior: "smooth" });
      if (state.activeTab !== "all") {
        setActiveTab("all");
      }
    });

    els.backToTop.addEventListener("click", () => {
      global.scrollTo({ top: 0, behavior: "smooth" });
    });

    global.addEventListener(
      "scroll",
      () => {
        els.backToTop.hidden = global.scrollY < 320;
      },
      { passive: true }
    );

    global.addEventListener("keydown", (event) => {
      const activeTag = document.activeElement ? document.activeElement.tagName : "";
      const isTyping = activeTag === "INPUT" || activeTag === "TEXTAREA";

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        els.searchInput.focus();
        els.searchInput.select();
      } else if (event.key === "/" && !isTyping) {
        event.preventDefault();
        els.searchInput.focus();
      } else if (event.key === "Escape" && document.activeElement === els.searchInput) {
        if (els.searchInput.value) {
          els.searchInput.value = "";
          state.searchQuery = "";
          updateSearchUi();
          renderCurrentView();
        } else {
          els.searchInput.blur();
        }
      }
    });

    global.addEventListener("hashchange", () => {
      const nextTab = readInitialTabFromHash();
      if (nextTab !== state.activeTab) {
        setActiveTab(nextTab);
      }
    });
  }

  function init() {
    cacheElements();
    state.activeTab = readInitialTabFromHash();
    ui.renderNavTabs(els.navTabs, config.tabs, state.activeTab, computeSidebarCounts(), setActiveTab);
    updateSearchUi();
    bindEvents();
    loadAndRender(false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window);
