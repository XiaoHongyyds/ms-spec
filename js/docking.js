/* ============================================================================
 * 桌面级模块化停靠布局引擎：跨栏拖拽换位、分栏宽窄拖动、面板高度自由缩放 (js/docking.js)
 * ============================================================================ */
window.MSSpec = window.MSSpec || {};

window.MSSpec.initDockingLayout = function () {
  const STORAGE_KEY = "ms_spec_dock_layout_v1";
  const DEFAULT_LAYOUT = {
    leftW: 340,
    rightW: 450,
    columns: {
      "col-left": ["mod-input", "mod-catalog"],
      "col-center": ["mod-plot"],
      "col-right": ["mod-analysis"]
    },
    heights: {}
  };

  function loadLayout() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return JSON.parse(JSON.stringify(DEFAULT_LAYOUT));
      const parsed = JSON.parse(raw);
      return {
        leftW: Number(parsed.leftW) || DEFAULT_LAYOUT.leftW,
        rightW: Number(parsed.rightW) || DEFAULT_LAYOUT.rightW,
        columns: parsed.columns || DEFAULT_LAYOUT.columns,
        heights: parsed.heights || {}
      };
    } catch {
      return JSON.parse(JSON.stringify(DEFAULT_LAYOUT));
    }
  }

  let layout = loadLayout();

  function saveLayout() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(layout));
    } catch {
      // ignore storage errors
    }
  }

  function applyWidths() {
    document.documentElement.style.setProperty("--col-left-w", `${layout.leftW}px`);
    document.documentElement.style.setProperty("--col-right-w", `${layout.rightW}px`);
  }

  function applyModulesAndHeights() {
    const allIds = new Set(["mod-input", "mod-catalog", "mod-plot", "mod-analysis"]);
    const placed = new Set();

    for (const [colId, modIds] of Object.entries(layout.columns)) {
      const colEl = document.getElementById(colId);
      if (!colEl) continue;
      for (const mid of modIds) {
        const card = document.querySelector(`[data-module-id="${mid}"]`);
        if (card) {
          colEl.appendChild(card);
          placed.add(mid);
        }
      }
    }
    // 兜底：若存在未记录的模块放回中间列
    for (const mid of allIds) {
      if (!placed.has(mid)) {
        const card = document.querySelector(`[data-module-id="${mid}"]`);
        const center = document.getElementById("col-center");
        if (card && center) center.appendChild(card);
      }
    }

    // 应用自定义高度
    document.querySelectorAll("[data-module-id]").forEach(card => {
      const mid = card.getAttribute("data-module-id");
      const h = layout.heights[mid];
      if (h && Number.isFinite(h)) {
        card.style.height = `${h}px`;
        card.style.overflowY = "auto";
      } else {
        card.style.height = "";
        card.style.overflowY = "";
      }
    });
  }

  function syncColumnsStateFromDom() {
    ["col-left", "col-center", "col-right"].forEach(colId => {
      const colEl = document.getElementById(colId);
      if (!colEl) return;
      layout.columns[colId] = Array.from(colEl.querySelectorAll(":scope > [data-module-id]"))
        .map(el => el.getAttribute("data-module-id"));
    });
    saveLayout();
  }

  // ---------- 1. 列间分割条拖动调宽 ----------
  function bindSplitter(splitterId, side) {
    const sp = document.getElementById(splitterId);
    if (!sp) return;
    let startX = 0;
    let startW = 0;

    sp.addEventListener("mousedown", e => {
      e.preventDefault();
      startX = e.clientX;
      startW = side === "left" ? layout.leftW : layout.rightW;
      sp.classList.add("dragging");
      document.body.style.cursor = "col-resize";

      const onMove = ev => {
        const dx = ev.clientX - startX;
        if (side === "left") {
          layout.leftW = Math.max(240, Math.min(640, startW + dx));
        } else {
          layout.rightW = Math.max(280, Math.min(760, startW - dx));
        }
        applyWidths();
      };

      const onUp = () => {
        sp.classList.remove("dragging");
        document.body.style.cursor = "";
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        saveLayout();
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });
  }

  // ---------- 2. 卡片跨栏拖拽换位 (从标题栏拖动手柄发起) ----------
  let draggedCard = null;

  document.querySelectorAll("[data-module-id]").forEach(card => {
    const handle = card.querySelector(".drag-handle");
    if (handle) {
      handle.addEventListener("mousedown", () => {
        card.setAttribute("draggable", "true");
      });
      handle.addEventListener("mouseup", () => {
        card.setAttribute("draggable", "false");
      });
    }

    card.addEventListener("dragstart", e => {
      draggedCard = card;
      card.classList.add("is-dragging");
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", card.getAttribute("data-module-id"));
    });

    card.addEventListener("dragend", () => {
      if (draggedCard) draggedCard.classList.remove("is-dragging");
      card.setAttribute("draggable", "false");
      draggedCard = null;
      document.querySelectorAll(".dock-column").forEach(c => c.classList.remove("drag-over"));
      syncColumnsStateFromDom();
    });

    // 为每张模块卡片底部注入拖拽调高条
    const resizer = document.createElement("div");
    resizer.className = "card-height-resizer";
    resizer.title = window.MSSpec.t
      ? window.MSSpec.t("resizerTitle")
      : "上下拖拽调整此模块高度（双击恢复自适应高度）";
    card.appendChild(resizer);

    resizer.addEventListener("mousedown", e => {
      e.preventDefault();
      e.stopPropagation();
      const startY = e.clientY;
      const startH = card.getBoundingClientRect().height;
      const mid = card.getAttribute("data-module-id");
      document.body.style.cursor = "ns-resize";

      const onMove = ev => {
        const nextH = Math.max(180, Math.round(startH + (ev.clientY - startY)));
        card.style.height = `${nextH}px`;
        card.style.overflowY = "auto";
        layout.heights[mid] = nextH;
      };
      const onUp = () => {
        document.body.style.cursor = "";
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
        saveLayout();
      };
      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    });

    resizer.addEventListener("dblclick", e => {
      e.stopPropagation();
      const mid = card.getAttribute("data-module-id");
      delete layout.heights[mid];
      card.style.height = "";
      card.style.overflowY = "";
      saveLayout();
    });
  });

  document.querySelectorAll(".dock-column").forEach(col => {
    col.addEventListener("dragover", e => {
      if (!draggedCard) return;
      e.preventDefault();
      col.classList.add("drag-over");

      const cards = Array.from(col.querySelectorAll(":scope > [data-module-id]:not(.is-dragging)"));
      let afterEl = null;
      for (const c of cards) {
        const box = c.getBoundingClientRect();
        if (e.clientY < box.top + box.height / 2) {
          afterEl = c;
          break;
        }
      }
      if (afterEl) col.insertBefore(draggedCard, afterEl);
      else col.appendChild(draggedCard);
    });

    col.addEventListener("dragleave", e => {
      if (!col.contains(e.relatedTarget)) {
        col.classList.remove("drag-over");
      }
    });

    col.addEventListener("drop", e => {
      e.preventDefault();
      col.classList.remove("drag-over");
      syncColumnsStateFromDom();
    });
  });

  // ---------- 3. 重置布局按钮 ----------
  const resetBtn = document.getElementById("btn-reset-layout");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      layout = JSON.parse(JSON.stringify(DEFAULT_LAYOUT));
      saveLayout();
      applyWidths();
      applyModulesAndHeights();
    });
  }

  applyWidths();
  applyModulesAndHeights();
  bindSplitter("splitter-lc", "left");
  bindSplitter("splitter-cr", "right");
};
