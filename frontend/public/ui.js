const iconPaths = {
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  film: "M4 3h16v18H4zM8 3v18M16 3v18M4 8h4m8 0h4M4 16h4m8 0h4",
  building: "M4 21V5l8-3 8 3v16M8 8h2m4 0h2M8 12h2m4 0h2M10 21v-5h4v5",
  room: "M4 21V3h13v18M8 21h13M13 12h.01",
  seat: "M5 12V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v7M3 10v7h18v-7M6 17v4m12-4v4",
  calendar: "M4 5h16v16H4zM8 3v4m8-4v4M4 11h16m-12 4h3m2 0h3",
  receipt: "M5 3h14v18l-3-2-4 2-4-2-3 2zM8 7h8m-8 4h8m-8 4h5",
  wallet: "M3 5h17v15H3zM3 5l14-3v3M15 11h6v5h-6z",
  undo: "M9 5 4 10l5 5M4 10h10a6 6 0 0 1 0 12",
  food: "M4 9h11l-2 12H6zM6 9V5m4 4V3m8 7h4l-1 11h-4M18 10l2-8",
  tag: "m3 12 9-9h8v8l-9 10-8-9ZM16 7h.01",
  users:
    "M16 21v-3a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v3m18 0v-3a4 4 0 0 0-3-4M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8m8 0a4 4 0 0 1 0 8",
  shield: "m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6zM8 12l3 3 5-6",
  scan: "M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M7 7v10m3-10v10m4-10v10m3-10v10",
  mail: "M3 5h18v14H3zM3 6l9 7 9-7",
  history: "M3 11a9 9 0 1 1 3 8M3 4v7h7m2-5v6l4 2",
  chart: "M3 3v18h18M7 16v-4m5 4V7m5 9V4",
  search: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14m5 12 6 6",
  copy: "M8 8h13v13H8zM16 8V3H3v13h5",
  menu: "M3 6h18M3 12h18M3 18h18",
  chevron: "m9 5 7 7-7 7",
  user: "M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8m-8 18v-2a8 8 0 0 1 16 0v2",
  logout: "M9 3H3v18h6m6-14 5 5-5 5m-9-5h14",
  check: "m5 12 4 4L19 6",
  alert: "m12 3 10 18H2zM12 9v4m0 4h.01",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18m0 4v5l4 2",
  camera: "M3 7h4l2-3h6l2 3h4v13H3zM12 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8",
  arrow: "M4 12h16m-6-6 6 6-6 6",
  download: "M12 3v12m-5-5 5 5 5-5M3 17v4h18v-4",
  ticket: "M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM15 5v14",
  close: "m6 6 12 12M6 18 18 6",
  edit: "m3 17 12-12 4 4L7 21H3zM14 6l4 4",
  plus: "M12 4v16M4 12h16",
  filter: "M3 5h18l-7 8v6l-4 2v-8z",
};
const icon = (name, cls = "") =>
  `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${iconPaths[name] || iconPaths.grid}"/></svg>`;
const stateNames = {
  PENDING: "Đang chờ",
  AWAITING_PAYMENT: "Chờ thanh toán",
  CONFIRMED: "Đã thanh toán",
  PAYMENT_REVIEW: "Cần đối soát",
  CANCELLED: "Đã hủy",
  EXPIRED: "Hết hạn",
  REFUNDED: "Đã hoàn tiền",
  CREATED: "Chờ phê duyệt",
  SUBMITTING: "Đang xử lý",
  SUCCESS: "Thành công",
  FAILED: "Thất bại",
  UNKNOWN: "Chờ đối soát",
  REVIEW_REQUIRED: "Cần đối soát",
  SENDING: "Đang gửi",
  SENT: "Đã gửi",
  ACTIVE: "Hoạt động",
  LOCKED: "Đã khóa",
  CUSTOMER: "Khách hàng",
  STAFF: "Nhân viên",
  ADMIN: "Quản trị viên",
  STANDARD: "Ghế thường",
  VIP: "Ghế VIP",
  COUPLE: "Ghế đôi",
  AISLE: "Lối đi",
  FIXED: "Số tiền cố định",
  PERCENT: "Phần trăm",
  PAYMENT: "Xác nhận thanh toán",
  TICKET: "Vé điện tử",
  READY: "Đã mở bán",
  SUBSCRIBED: "Đã đăng ký",
};
const stateLabel = (value, context = "") =>
  value === "PENDING"
    ? context === "outbox"
      ? "Chờ gửi"
      : context === "orders"
        ? "Đang giữ ghế"
        : context === "payments"
          ? "Chờ xác nhận"
          : "Đang chờ"
    : stateNames[value] || "Chưa cập nhật";
const badge = (value, label) =>
  `<span class="status-badge status-${esc(String(value).toLowerCase())}"><i></i>${esc(label || stateLabel(value))}</span>`;
const shortId = (value) => {
  const s = String(value || "");
  return s.length > 16 ? s.slice(0, 8) + "…" + s.slice(-4) : s;
};
const copyId = (value) =>
  `<span class="code-value"><span title="${esc(value)}">${esc(shortId(value))}</span><button class="icon-button copy-button" type="button" data-copy="${esc(value)}" aria-label="Sao chép mã đầy đủ">${icon("copy")}</button></span>`;
const fold = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
function emptyState(title, description = "", name = "receipt") {
  return `<section class="empty-state" role="status"><span class="empty-icon">${icon(name)}</span><h3>${esc(title)}</h3><p>${esc(description)}</p></section>`;
}
function loadingState(rows = 4) {
  return `<div class="ui-loading" role="status" aria-label="Đang tải dữ liệu" aria-busy="true">${Array.from({ length: rows }, () => '<div class="ui-skeleton"></div>').join("")}<span class="sr-only">Đang tải dữ liệu…</span></div>`;
}
const uiError = (message) =>
  `<div class="notice error" role="alert">${icon("alert")}<span>${esc(message)}</span></div>`;
function pagination(total, current, size = 15, namespace = "list") {
  const pages = Math.max(1, Math.ceil(total / size));
  return `<div class="pagination"><span>${total ? `${(current - 1) * size + 1}–${Math.min(current * size, total)} / ${total} bản ghi` : "0 bản ghi"}</span><div><button class="outline" data-${namespace}-page="${current - 1}" ${current <= 1 ? "disabled" : ""}>Trước</button><span>Trang ${current} / ${pages}</span><button class="outline" data-${namespace}-page="${current + 1}" ${current >= pages ? "disabled" : ""}>Sau</button></div></div>`;
}
let workspaceRole = null;
const workIcons = {
  dashboard: "grid",
  reports: "chart",
  movies: "film",
  cinemas: "building",
  rooms: "room",
  seats: "seat",
  showtimes: "calendar",
  orders: "receipt",
  payments: "wallet",
  refunds: "undo",
  concessions: "food",
  vouchers: "tag",
  customers: "users",
  staff: "shield",
  checks: "scan",
  outbox: "mail",
  audit: "history",
  checkin: "scan",
  shows: "calendar",
  history: "history",
  account: "user",
};
function backControl() {
  return '<div class="page-navigation"><button type="button" class="back-button" data-back>← Quay lại</button></div>';
}
function workspaceLayout({ role, title, active, nav, content, onSelect }) {
  const previousNavScroll = $("#work-sidebar nav")?.scrollTop || 0;
  workspaceRole = role;
  document.body.dataset.view = page;
  document.body.classList.add("workspace-mode");
  $("#app").className = "app-workspace";
  const collapsed = localStorage.getItem("cineverse-sidebar") === "compact",
    label = role === "ADMIN" ? "Quản trị viên" : "Quầy nhân viên",
    home = role === "ADMIN" ? "admin" : "checkin";
  $("#app").innerHTML =
    `<aside class="work-sidebar ${collapsed ? "is-compact" : ""}" id="work-sidebar"><a class="brand work-brand" href="#" data-page="${home}" aria-label="CineVerse ${label}">C<span>V</span><b>Cine<span>Verse</span></b></a><div class="work-role"><i></i><span>${label}</span></div><nav aria-label="${label}">${[
      ...new Set(nav.map((n) => n.group || "Nghiệp vụ")),
    ]
      .map(
        (group) =>
          `<section class="nav-group"><p>${esc(group)}</p>${nav
            .filter((n) => (n.group || "Nghiệp vụ") === group)
            .map(
              (n) =>
                `<button title="${esc(n.label)}" class="work-nav-link ${n.id === active ? "active" : ""}" ${role === "ADMIN" ? `data-admin-section="${n.id}"` : `data-desk="${n.id}"`} data-work-nav="${n.id}" ${n.id === active ? 'aria-current="page"' : ""}>${icon(n.icon || workIcons[n.id])}<span>${esc(n.label)}</span>${icon("chevron", "nav-chevron")}</button>`,
            )
            .join("")}</section>`,
      )
      .join(
        "",
      )}</nav><div class="work-sidebar-bottom">${role === "STAFF" && session.user.role === "ADMIN" ? `<button data-page="admin" class="work-nav-link">${icon("grid")}<span>Trở về quản trị</span></button>` : ""}${role === "ADMIN" ? `<button id="admin-staff-desk" class="work-nav-link">${icon("scan")}<span>Mở quầy nhân viên</span></button>` : ""}<span class="work-signature">CINEVERSE · OPERATIONS</span></div></aside><button class="work-backdrop" id="work-backdrop" aria-label="Đóng menu" hidden></button><div class="work-area ${collapsed ? "sidebar-compact" : ""}"><header class="work-header"><button class="icon-button" id="work-menu" aria-label="Thu gọn hoặc mở thanh điều hướng" aria-expanded="${!collapsed}">${icon("menu")}</button><div class="breadcrumb"><span>${label}</span>${icon("chevron")}<strong>${esc(title)}</strong></div><details class="work-account"><summary>${session.user.avatar ? `<img class="work-avatar" src="${esc(session.user.avatar)}" alt="">` : `<span class="work-avatar">${esc(session.user.name?.slice(0, 1).toUpperCase() || "C")}</span>`}<span><b>${esc(session.user.name)}</b><small>${label}</small></span>${icon("chevron")}</summary><div class="account-popover"><button data-page="settings">${icon("user")}Hồ sơ cá nhân</button><button id="logout">${icon("logout")}Đăng xuất</button></div></details></header><main class="work-content" id="work-content">${backControl()}<div class="workspace-header"><div><div class="eyebrow">${role === "ADMIN" ? "TRUNG TÂM ĐIỀU HÀNH" : "CINEVERSE / QUẦY PHỤC VỤ"}</div><h1>${esc(title)}</h1></div><span class="work-date">${new Date().toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" })}</span></div>${content}</main></div>`;
  $("#work-sidebar nav").scrollTop = previousNavScroll;
  const sidebar = $("#work-sidebar"),
    area = $(".work-area"),
    backdrop = $("#work-backdrop"),
    menu = $("#work-menu");
  const close = () => {
    sidebar.classList.remove("drawer-open");
    backdrop.hidden = true;
    menu.setAttribute("aria-expanded", "false");
  };
  menu.onclick = () => {
    if (innerWidth <= 1000) {
      const open = sidebar.classList.toggle("drawer-open");
      backdrop.hidden = !open;
      menu.setAttribute("aria-expanded", String(open));
    } else {
      const compact = sidebar.classList.toggle("is-compact");
      area.classList.toggle("sidebar-compact", compact);
      localStorage.setItem(
        "cineverse-sidebar",
        compact ? "compact" : "expanded",
      );
      menu.setAttribute("aria-expanded", String(!compact));
    }
  };
  backdrop.onclick = close;
  document.querySelectorAll("[data-work-nav]").forEach(
    (button) =>
      (button.onclick = () => {
        close();
        onSelect(button.dataset.workNav);
      }),
  );
  $("#admin-staff-desk")?.addEventListener("click", () => navigate("checkin"));
  bindPageActions();
}
document.addEventListener("click", async (event) => {
  const back = event.target.closest("[data-back]");
  if (back) {
    event.preventDefault();
    const dialog = back.closest("dialog");
    if (dialog) dialog.close();
    else {
      back.disabled = true;
      try {
        await goBack();
      } catch (error) {
        toast(error);
      } finally {
        if (back.isConnected) back.disabled = false;
      }
    }
    return;
  }
  const button = event.target.closest("[data-copy]");
  if (!button) return;
  try {
    await navigator.clipboard.writeText(button.dataset.copy);
    toast("Đã sao chép mã đầy đủ");
  } catch {
    toast("Không sao chép được. Bạn có thể chọn mã trong phần chi tiết.");
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    $("#work-sidebar")?.classList.remove("drawer-open");
    if ($("#work-backdrop")) $("#work-backdrop").hidden = true;
  }
});

function snackSummary(items) {
  return `<div class="snack-summary">${items.map((i) => `<div class="summary-line"><span>${esc(i.name)} <b>×${i.quantity}</b></span><strong>${money(i.unitPrice * i.quantity)}</strong></div>`).join("")}</div>`;
}
