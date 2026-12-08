let adminRenderVersion = 0;
let adminSection = "dashboard",
  adminPageNumber = 1;
const adminSections = {
  dashboard: "Tổng quan",
  movies: "Phim",
  cinemas: "Rạp chiếu",
  rooms: "Phòng chiếu",
  seats: "Sơ đồ ghế",
  showtimes: "Suất chiếu",
  orders: "Đơn đặt vé",
  payments: "Giao dịch",
  concessions: "Bắp nước & tồn kho",
  vouchers: "Voucher",
  customers: "Khách hàng",
  staff: "Nhân viên & phân quyền",
  checks: "Lịch sử kiểm vé",
  outbox: "Email vé",
  audit: "Nhật ký",
};
const adminColumns = {
  movies: ["title", "genre", "duration", "published"],
  cinemas: ["name", "address", "active"],
  rooms: ["name", "cinemaId", "active"],
  showtimes: ["movieId", "room", "startAt", "basePrice", "active"],
  orders: ["id", "movieId", "startAt", "status", "total"],
  payments: ["ref", "bookingId", "amount", "status", "transactionNo"],
  refunds: ["id", "bookingId", "amount", "status"],
  concessions: ["name", "category", "price", "stock", "active"],
  vouchers: ["code", "label", "endsAt", "maxUses", "active"],
  customers: ["name", "email", "verified", "disabled"],
  staff: ["name", "email", "role", "disabled"],
  checks: ["code", "usedAt", "staffId"],
  outbox: ["bookingId", "kind", "status", "attempts", "error"],
  audit: ["action", "entityId", "userId", "createdAt"],
};
const labels = {
  id: "Mã",
  title: "Tên phim",
  genre: "Thể loại",
  duration: "Phút",
  published: "Hiển thị",
  name: "Tên",
  address: "Địa chỉ",
  active: "Hoạt động",
  cinemaId: "Rạp",
  movieId: "Phim",
  room: "Phòng",
  roomId: "Phòng",
  startAt: "Bắt đầu",
  basePrice: "Giá vé",
  status: "Trạng thái",
  total: "Tổng tiền",
  ref: "Mã giao dịch",
  bookingId: "Mã đơn",
  amount: "Số tiền",
  transactionNo: "Mã VNPay",
  category: "Danh mục",
  price: "Giá bán",
  stock: "Tồn kho",
  code: "Mã",
  label: "Mô tả",
  endsAt: "Hết hạn",
  maxUses: "Tổng lượt tối đa",
  perUser: "Lượt mỗi khách",
  email: "Email",
  verified: "Xác minh",
  disabled: "Khóa",
  role: "Vai trò",
  usedAt: "Kiểm lúc",
  staffId: "Nhân viên",
  action: "Thao tác",
  entityId: "Đối tượng",
  userId: "Tài khoản",
  createdAt: "Thời điểm",
  description: "Nội dung",
  poster: "Ảnh poster (liên kết HTTPS)",
  backdrop: "Ảnh nền (liên kết HTTPS)",
  trailer: "URL trailer YouTube",
  director: "Đạo diễn",
  cast: "Diễn viên (cách nhau bằng dấu phẩy)",
  country: "Quốc gia",
  releaseDate: "Khởi chiếu",
  rating: "Phân loại tuổi",
  comingSoon: "Sắp chiếu",
  salesOpen: "Mở bán",
  image: "Ảnh sản phẩm (liên kết HTTPS)",
  startsAt: "Bắt đầu áp dụng",
  "rules.type": "Kiểu giảm",
  "rules.value": "Mức giảm",
  "rules.cap": "Giảm tối đa (₫)",
  "rules.minOrder": "Đơn tối thiểu (₫)",
  "rules.minSnack": "Bắp nước tối thiểu (₫)",
  password: "Mật khẩu mới",
  cinemaIds: "Rạp phụ trách (để trống: toàn hệ thống)",
  kind: "Loại",
  attempts: "Lần thử",
  error: "Thông báo",
};
const formFields = {
  movies: [
    ["title"],
    ["genre"],
    ["duration", "number"],
    ["rating", ["P", "K", "T13", "T16", "T18"]],
    ["description", "textarea"],
    ["director"],
    ["cast"],
    ["country"],
    ["releaseDate", "date"],
    ["poster", "url"],
    ["backdrop", "url"],
    ["trailer", "url"],
    ["published", "checkbox"],
    ["comingSoon", "checkbox"],
    ["salesOpen", "checkbox"],
  ],
  cinemas: [["name"], ["address"], ["active", "checkbox"]],
  rooms: [["name"], ["cinemaId", "cinemas"], ["active", "checkbox"]],
  showtimes: [
    ["movieId", "movies"],
    ["roomId", "rooms"],
    ["startAt", "datetime-local"],
    ["basePrice", "number"],
    ["active", "checkbox"],
  ],
  concessions: [
    ["name"],
    ["category"],
    ["description", "textarea"],
    ["price", "number"],
    ["stock", "number"],
    ["image", "url"],
    ["active", "checkbox"],
  ],
  vouchers: [
    ["code"],
    ["label"],
    ["rules.type", ["PERCENT", "FIXED"]],
    ["rules.value", "number"],
    ["rules.cap", "number"],
    ["rules.minOrder", "number"],
    ["rules.minSnack", "number"],
    ["startsAt", "datetime-local"],
    ["endsAt", "datetime-local"],
    ["maxUses", "number"],
    ["perUser", "number"],
    ["active", "checkbox"],
  ],
  customers: [
    ["name"],
    ["email", "email"],
    ["password", "password"],
    ["role", ["CUSTOMER", "STAFF", "ADMIN"]],
    ["disabled", "checkbox"],
    ["cinemaIds", "cinemas-multiple"],
  ],
  staff: [
    ["name"],
    ["email", "email"],
    ["password", "password"],
    ["role", ["STAFF", "CUSTOMER", "ADMIN"]],
    ["disabled", "checkbox"],
    ["cinemaIds", "cinemas-multiple"],
  ],
};
async function allAdminRows(resource) {
  let rows = [],
    page = 1;
  while (true) {
    const result = await api(`/admin/data/${resource}?size=100&page=${page++}`);
    rows.push(...result.rows);
    if (rows.length >= result.total) return rows;
  }
}
function adminNavigation() {
  const groups = {
    dashboard: "Tổng quan",
    movies: "Quản lý rạp",
    cinemas: "Quản lý rạp",
    rooms: "Quản lý rạp",
    seats: "Quản lý rạp",
    showtimes: "Quản lý rạp",
    orders: "Kinh doanh",
    payments: "Kinh doanh",
    concessions: "Kinh doanh",
    vouchers: "Kinh doanh",
    customers: "Người dùng",
    staff: "Người dùng",
    checks: "Hệ thống",
    outbox: "Hệ thống",
    audit: "Hệ thống",
  };
  return Object.entries(adminSections).map(([id, label]) => ({
    id,
    label,
    group: groups[id],
  }));
}
function adminShell(content) {
  workspaceLayout({
    role: "ADMIN",
    title: adminSections[adminSection],
    active: adminSection,
    nav: adminNavigation(),
    content,
    onSelect: (id) => {
      adminSection = id;
      adminPageNumber = 1;
      navigate("admin");
    },
  });
}
let adminLookups = {};
async function loadAdminLookups() {
  const keys = ["movies", "cinemas", "rooms", "customers", "staff"];
  const results = await Promise.all(keys.map(allAdminRows));
  adminLookups = Object.fromEntries(
    keys.map((key, i) => [
      key,
      new Map(results[i].map((row) => [row.id, row])),
    ]),
  );
}
const moneyFields = new Set([
  "total",
  "amount",
  "price",
  "basePrice",
  "unitPrice",
  "discount",
  "snackTotal",
  "seatTotal",
  "refundedAmount",
]);
const dateFields = new Set([
  "startAt",
  "createdAt",
  "usedAt",
  "endsAt",
  "startsAt",
  "confirmedAt",
  "expiresAt",
  "snacksDeliveredAt",
  "updatedAt",
  "sentAt",
  "nextAttemptAt",
]);
const auditNames = {
  TICKET_CHECK_IN: "Kiểm vé vào rạp",
  SNACKS_DELIVERED: "Giao bắp nước",
  ORDER_CANCELLED: "Hủy đơn",
  REFUND_CREATED: "Tạo yêu cầu hoàn tiền",
  REFUND_CANCELLED: "Hủy yêu cầu hoàn tiền",
  REFUND_EXECUTED: "Gửi yêu cầu hoàn tiền",
  USER_UPDATED: "Cập nhật tài khoản",
  USER_CREATED: "Tạo tài khoản",
  MAIL_RETRIED: "Gửi lại email",
  ROOM_LAYOUT_UPDATE: "Cập nhật sơ đồ ghế",
  ORDER_CANCEL: "Hủy đơn chưa thanh toán",
  MAIL_RETRY: "Gửi lại email vé",
  PAYMENT_QUERY: "Truy vấn giao dịch VNPay",
  REFUND_CREATE: "Tạo yêu cầu hoàn tiền",
  REFUND_CANCEL: "Hủy yêu cầu hoàn tiền",
  REFUND_RECONCILE: "Đối soát hoàn tiền",
  REFUND_EXECUTE: "Gửi yêu cầu hoàn tiền",
  REFUND_RESULT: "Ghi nhận kết quả hoàn tiền",
};
function formatAdminCell(key, value, row = {}) {
  if (key === "stock")
    return value === null
      ? "Không giới hạn"
      : value === undefined
        ? "Chưa thiết lập"
        : Number(value) === 0
          ? badge("FAILED", "Hết hàng")
          : esc(value);
  if (["endsAt", "maxUses", "perUser"].includes(key) && value == null)
    return "Không giới hạn";
  if (value == null || value === "")
    return '<span class="muted">Chưa cập nhật</span>';
  if (key === "movieId")
    return esc(
      adminLookups.movies?.get(value)?.title ||
        row.movie?.title ||
        "Phim chưa được cập nhật",
    );
  if (key === "cinemaId")
    return esc(
      adminLookups.cinemas?.get(value)?.name || "Rạp chưa được cập nhật",
    );
  if (key === "roomId")
    return esc(
      adminLookups.rooms?.get(value)?.name ||
        row.room ||
        "Phòng chưa được cập nhật",
    );
  if (["userId", "staffId", "snacksDeliveredBy"].includes(key)) {
    const u =
      adminLookups.staff?.get(value) || adminLookups.customers?.get(value);
    return esc(u?.name || "Tài khoản không còn trong danh sách");
  }
  if (key === "title" && adminSection === "movies")
    return `<div class="movie-cell"><img src="${esc(row.poster || "/assets/poster-fallback.svg")}" alt=""><strong>${esc(value)}</strong></div>`;
  if (["status", "role", "kind", "type"].includes(key))
    return badge(value, stateLabel(value, adminSection));
  if (
    ["id", "bookingId", "ref", "transactionNo", "entityId", "code"].includes(
      key,
    )
  )
    return copyId(value);
  if (typeof value === "boolean")
    return badge(
      value ? "ACTIVE" : "LOCKED",
      key === "disabled"
        ? value
          ? "Đã khóa"
          : "Hoạt động"
        : key === "verified"
          ? value
            ? "Đã xác minh"
            : "Chưa xác minh"
          : value
            ? "Đang bật"
            : "Đã tắt",
    );
  if (moneyFields.has(key)) return `<span class="money">${money(value)}</span>`;
  if (dateFields.has(key))
    return `<span class="date-value">${date(value)}</span>`;
  if (key === "action") {
    const match = value.match(
      /^(MOVIES|CINEMAS|ROOMS|SHOWTIMES|CONCESSIONS|VOUCHERS|USERS)_(CREATE|UPDATE)$/,
    );
    const resource = {
      MOVIES: "phim",
      CINEMAS: "rạp",
      ROOMS: "phòng",
      SHOWTIMES: "suất chiếu",
      CONCESSIONS: "bắp nước",
      VOUCHERS: "voucher",
      USERS: "tài khoản",
    };
    return esc(
      auditNames[value] ||
        (match
          ? `${match[2] === "CREATE" ? "Thêm" : "Cập nhật"} ${resource[match[1]]}`
          : "Hoạt động hệ thống"),
    );
  }
  if (Array.isArray(value))
    return (
      value
        .map((v) => esc(typeof v === "string" ? v : ""))
        .filter(Boolean)
        .join(", ") || "Chưa cập nhật"
    );
  if (typeof value === "object")
    return '<span class="muted">Xem thông tin bên dưới</span>';
  return esc(value);
}
async function adminPage() {
  const renderVersion = ++adminRenderVersion;
  if (session?.user.role !== "ADMIN") return navigate("home");
  adminShell(loadingState());
  try {
    if (adminSection === "dashboard") return await dashboardView();
    if (adminSection === "seats") return await roomLayoutView();
    await loadAdminLookups();
    if (renderVersion !== adminRenderVersion || page !== "admin") return;
    adminShell(
      `${adminSection === "checks" ? '<p class="muted">Lịch sử vé đã được xác nhận tại quầy. Để quét vé mới, chọn “Mở quầy nhân viên” → “Kiểm vé”.</p>' : ""}<div class="admin-toolbar"><input id="admin-search" type="search" placeholder="Tìm kiếm" aria-label="Tìm kiếm"><input id="admin-status" placeholder="Lọc trạng thái" aria-label="Trạng thái"><label>Từ ngày<input id="admin-from" type="date"></label><label>Đến ngày<input id="admin-to" type="date"></label><button class="outline" id="admin-filter">Lọc</button>${formFields[adminSection] ? '<button class="primary" id="admin-add">Thêm mới</button>' : ""}</div><div id="admin-table" role="status">Đang tải...</div><div class="pagination"><button class="outline" id="admin-prev">← Trước</button><span id="admin-count"></span><button class="outline" id="admin-next">Sau →</button></div>`,
    );
    const statuses = ["orders"].includes(adminSection)
      ? [
          "PENDING",
          "AWAITING_PAYMENT",
          "CONFIRMED",
          "PAYMENT_REVIEW",
          "CANCELLED",
          "EXPIRED",
          "REFUNDED",
        ]
      : adminSection === "refunds"
        ? ["CREATED", "SUBMITTING", "SUCCESS", "FAILED", "UNKNOWN", "CANCELLED"]
        : adminSection === "payments"
          ? ["PENDING", "SUCCESS", "FAILED", "REVIEW_REQUIRED"]
          : adminSection === "outbox"
            ? ["PENDING", "SENDING", "SENT", "FAILED"]
            : ["customers", "staff"].includes(adminSection)
              ? ["ACTIVE", "LOCKED", "CUSTOMER", "STAFF", "ADMIN"]
              : [
                    "movies",
                    "cinemas",
                    "rooms",
                    "showtimes",
                    "concessions",
                    "vouchers",
                  ].includes(adminSection)
                ? ["true", "false"]
                : [];
    $("#admin-status").outerHTML =
      `<select id="admin-status" aria-label="Lọc trạng thái"><option value="">Tất cả trạng thái</option>${statuses.map((s) => `<option value="${s}">${{ true: "Đang hoạt động", false: "Đã ẩn / ngừng", ACTIVE: "Tài khoản hoạt động", LOCKED: "Đã khóa" }[s] || bookingStatus(s)}</option>`).join("")}</select>`;
    $("#admin-status").hidden = !statuses.length;
    if (
      ![
        "orders",
        "payments",
        "refunds",
        "checks",
        "outbox",
        "audit",
        "showtimes",
      ].includes(adminSection)
    ) {
      $("#admin-from").closest("label").hidden = true;
      $("#admin-to").closest("label").hidden = true;
    }
    $("#admin-search").placeholder =
      "Tìm trong " + adminSections[adminSection].toLowerCase() + "…";
    let sort = "createdAt",
      direction = "desc",
      rows = [];
    let loadVersion = 0;
    const load = async () => {
      const version = ++loadVersion;
      $("#admin-table").innerHTML = loadingState();
      try {
        const params = new URLSearchParams({
          page: adminPageNumber,
          size: 15,
          q: $("#admin-search").value,
          status: $("#admin-status").value,
          sort,
          direction,
          from: $("#admin-from").value,
          to: $("#admin-to").value,
        });
        const result = await api(`/admin/data/${adminSection}?${params}`);
        if (
          renderVersion !== adminRenderVersion ||
          version !== loadVersion ||
          page !== "admin"
        )
          return;
        rows = result.rows;
        if (["refunds", "outbox"].includes(adminSection)) {
          clearInterval(timer);
          if (
            rows.some((r) =>
              ["PENDING", "SENDING", "SUBMITTING"].includes(r.status),
            )
          )
            timer = setInterval(load, 5000);
        }
        const columns = adminColumns[adminSection];
        $("#admin-table").innerHTML = rows.length
          ? `<div class="table-scroll"><table class="data-table"><thead><tr>${columns.map((c) => `<th><button data-sort="${c}">${labels[c] || c} <span aria-hidden="true">↕</span></button></th>`).join("")}<th>Thao tác</th></tr></thead><tbody>${rows.map((row, index) => `<tr>${columns.map((c) => `<td class="${moneyFields.has(c) ? "numeric" : ""}">${formatAdminCell(c, row[c], row)}</td>`).join("")}<td class="row-actions"><button class="ghost" data-detail="${index}">${icon("receipt")} Chi tiết</button>${formFields[adminSection] ? `<button class="outline" data-edit="${index}">${icon("edit")} Sửa</button>` : ""}${adminSection === "orders" && ["PENDING", "AWAITING_PAYMENT"].includes(row.status) ? `<button class="outline" data-cancel-order="${index}">Hủy đơn</button>` : ""}${adminSection === "refunds" && row.status === "CREATED" ? `<button class="outline" data-execute="${index}">Xác nhận hoàn</button><button class="ghost" data-cancel-refund="${index}">Hủy yêu cầu</button>` : ""}${adminSection === "refunds" && ["UNKNOWN", "SUBMITTING"].includes(row.status) ? `<button class="outline" data-refund-query="${index}">Đối soát</button>` : ""}${adminSection === "outbox" && row.status === "FAILED" ? `<button class="outline" data-retry-mail="${index}">Thử lại</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`
          : emptyState(
              "Chưa có " +
                adminSections[adminSection].toLowerCase() +
                " phù hợp",
              "Thử đổi bộ lọc hoặc từ khóa. Dữ liệu mới sẽ xuất hiện tại đây.",
              workIcons[adminSection],
            );
        $("#admin-count").textContent =
          `Trang ${result.page} / ${Math.max(1, Math.ceil(result.total / result.size))} · ${result.total} bản ghi`;
        $("#admin-prev").disabled = adminPageNumber === 1;
        $("#admin-next").disabled =
          adminPageNumber * result.size >= result.total;
        document.querySelectorAll("[data-sort]").forEach(
          (b) =>
            (b.onclick = () => {
              sort = b.dataset.sort;
              direction = direction === "asc" ? "desc" : "asc";
              load();
            }),
        );
        const action = (name, fn) =>
          document
            .querySelectorAll(`[data-${name}]`)
            .forEach(
              (b) =>
                (b.onclick = () =>
                  fn(rows[Number(b.getAttribute("data-" + name))]).catch(
                    toast,
                  )),
            );
        action("detail", async (row) => detailDialog(row));
        action("edit", (row) => editAdmin(adminSection, row, load));
        action("cancel-order", async (row) => {
          if (confirm("Hủy đơn chưa thanh toán?")) {
            await api(`/admin/orders/${row.id}/cancel`, {
              method: "POST",
              body: "{}",
            });
            await load();
          }
        });
        action("refund", (row) => refundDialog(row, load));
        action("execute", (row) => executeRefund(row, load));
        action("cancel-refund", async (row) => {
          if (confirm("Hủy yêu cầu hoàn tiền chưa gửi?")) {
            await api(`/admin/refunds/${row.id}/cancel`, {
              method: "POST",
              body: "{}",
            });
            await load();
          }
        });
        action("refund-query", async (row) => {
          const transactionNo =
            row.gatewayReply?.vnp_TransactionNo ||
            prompt(
              "Nhập mã giao dịch hoàn tiền từ cổng merchant VNPay (không dùng mã thanh toán gốc):",
              "",
            );
          if (!transactionNo) return;
          await api(`/admin/refunds/${row.id}/reconcile`, {
            method: "POST",
            body: JSON.stringify({ transactionNo }),
          });
          await load();
        });
        action("retry-mail", async (row) => {
          await api(`/admin/outbox/${row.id}/retry`, {
            method: "POST",
            body: "{}",
          });
          await load();
        });
      } catch (e) {
        if (
          $("#admin-table") &&
          renderVersion === adminRenderVersion &&
          version === loadVersion
        )
          $("#admin-table").textContent = e.message;
      }
    };
    $("#admin-filter").onclick = () => {
      adminPageNumber = 1;
      load();
    };
    $("#admin-search").onkeydown = (e) => {
      if (e.key === "Enter") $("#admin-filter").click();
    };
    $("#admin-add")?.addEventListener("click", () =>
      editAdmin(adminSection, null, load).catch(toast),
    );
    $("#admin-prev").onclick = () => {
      adminPageNumber--;
      load();
    };
    $("#admin-next").onclick = () => {
      adminPageNumber++;
      load();
    };
    await load();
  } catch (e) {
    adminShell(`<p class="notice error" role="alert">${esc(e.message)}</p>`);
  }
}
function modal(title, content) {
  document.querySelector("#admin-dialog")?.remove();
  document.body.insertAdjacentHTML(
    "beforeend",
    `<dialog id="admin-dialog">${backControl()}<header><h2>${esc(title)}</h2><button class="ghost" id="close-dialog" aria-label="Đóng">${icon("close")}</button></header>${content}</dialog>`,
  );
  const dialog = $("#admin-dialog");
  $("#close-dialog").onclick = () => dialog.close();
  dialog.addEventListener("close", () => dialog.remove());
  dialog.showModal();
  return dialog;
}
function detailDialog(row) {
  const extraLabels = {
    phone: "Điện thoại",
    rating: "Phân loại tuổi",
    seatIds: "Ghế",
    seatTotal: "Tiền vé",
    snackTotal: "Tiền bắp nước",
    discount: "Giảm giá",
    voucher: "Voucher",
    refundedAmount: "Đã hoàn",
    confirmedAt: "Xác nhận thanh toán",
    reason: "Lý do",
    expiresAt: "Hết hạn giữ ghế",
    snacksDeliveredAt: "Giao bắp nước",
    snacksDeliveredBy: "Người giao",
    nextAttemptAt: "Lần gửi tiếp theo",
    sentAt: "Gửi lúc",
    cinema: "Rạp",
    capacity: "Sức chứa",
    row: "Hàng",
    column: "Cột",
    maintenance: "Bảo trì",
    avatar: "Ảnh đại diện",
    birthday: "Ngày sinh",
    gender: "Giới tính",
  };
  const known = { ...labels, ...extraLabels };
  const fields = Object.entries(row).filter(
    ([key]) =>
      known[key] &&
      ![
        "password",
        "poster",
        "backdrop",
        "image",
        "trailer",
        "avatar",
      ].includes(key),
  );
  const section = (title, entries) =>
    `<section class="detail-section"><h3>${title}</h3><dl class="record-details">${entries.map(([k, v]) => `<div><dt>${esc(known[k] || k)}</dt><dd>${formatAdminCell(k, v, row)}</dd></div>`).join("")}</dl></section>`;
  let content = section("Thông tin chung", fields);
  if (row.customer)
    content += section(
      "Người đặt",
      Object.entries(row.customer).filter(([k]) =>
        ["name", "email", "phone"].includes(k),
      ),
    );
  if (row.rules)
    content += `<section class="detail-section"><h3>Điều kiện ưu đãi</h3><dl class="record-details">${Object.entries(
      row.rules,
    )
      .filter(([k]) => labels["rules." + k])
      .map(
        ([k, v]) =>
          `<div><dt>${labels["rules." + k]}</dt><dd>${k === "type" ? stateLabel(v) : v == null ? "Không giới hạn" : k === "value" && row.rules.type === "PERCENT" ? esc(v) + "%" : money(v)}</dd></div>`,
      )
      .join("")}</dl></section>`;
  if (row.cinemaIds)
    content += `<p><b>Rạp phụ trách:</b> ${row.cinemaIds.length ? row.cinemaIds.map((id) => esc(adminLookups.cinemas?.get(id)?.name || "Rạp chưa cập nhật")).join(", ") : "Toàn hệ thống"}</p>`;
  if (row.snackItems?.length)
    content += `<section class="detail-section"><h3>Bắp nước</h3>${snackSummary(row.snackItems)}</section>`;
  if (row.items?.length)
    content += `<section class="detail-section"><h3>Giá vé theo ghế</h3>${row.items.map((i) => `<div class="summary-line"><span>Ghế ${esc(i.seat)}</span><strong>${money(i.unitPrice)}</strong></div>`).join("")}</section>`;
  modal("Chi tiết " + adminSections[adminSection].toLowerCase(), content);
}
async function editAdmin(kind, old, refresh) {
  const fields = formFields[kind],
    lookups = {};
  for (const [, type] of fields)
    if (["cinemas", "rooms", "movies", "cinemas-multiple"].includes(type))
      lookups[type] = await allAdminRows(type.replace("-multiple", ""));
  const readValue = (key) =>
    key.split(".").reduce((value, k) => value?.[k], old || {});
  const required = new Set([
    "name",
    "title",
    "genre",
    "duration",
    "price",
    "code",
    "label",
    "rules.type",
    "rules.value",
    "movieId",
    "roomId",
    "cinemaId",
    "startAt",
    "basePrice",
    "email",
  ]);
  const html = fields
    .map(([key, type = "text"]) => {
      let value = readValue(key);
      if (
        value === undefined &&
        type === "checkbox" &&
        !["disabled", "comingSoon"].includes(key)
      )
        value = true;
      if (key === "cast") value = value?.join(", ");
      if (type === "datetime-local" && value) {
        const d = new Date(value);
        value = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 16);
      }
      const common = `name="${key}" ${required.has(key) ? "required" : ""} ${old && ["email", "code"].includes(key) ? "readonly" : ""}`;
      let input;
      if (type === "checkbox")
        input = `<input ${common} type="checkbox" ${value ? "checked" : ""}>`;
      else if (Array.isArray(type))
        input = `<select ${common}>${type
          .filter((x) => old || x !== "ADMIN")
          .map(
            (x) =>
              `<option value="${x}" ${value === x ? "selected" : ""}>${stateNames[x] || x}</option>`,
          )
          .join("")}</select>`;
      else if (lookups[type]) {
        const multiple = type.endsWith("multiple");
        input = `<select ${common} ${multiple ? "multiple" : ""}>${lookups[type].map((r) => `<option value="${esc(r.id)}" ${multiple ? ((value || []).includes(r.id) ? "selected" : "") : value === r.id ? "selected" : ""}>${esc(r.name || r.title)}</option>`).join("")}</select>`;
      } else if (type === "textarea")
        input = `<textarea ${common}>${esc(value || "")}</textarea>`;
      else
        input = `<input ${common} type="${type}" value="${type === "password" ? "" : esc(value ?? "")}" ${type === "number" ? 'min="0" step="1"' : ""} ${type === "password" ? 'autocomplete="new-password" minlength="12"' : ""}>`;
      return `<label class="field ${type === "checkbox" ? "check-field" : ""}">${labels[key] || key}${input}${["stock", "maxUses", "perUser", "rules.cap"].includes(key) ? "<small>Để trống: không giới hạn</small>" : ""}</label>`;
    })
    .join("");
  const users = ["customers", "staff"].includes(kind),
    dialog = modal(
      (old ? "Sửa " : "Thêm ") + adminSections[kind],
      `<form id="entity-form"><div class="editor-grid">${html}</div>${users && old ? '<label class="field">Mật khẩu quản trị viên (khi khóa, đổi quyền hoặc mật khẩu)<input type="password" name="adminPassword" autocomplete="current-password"></label>' : ""}<p role="alert" id="editor-error"></p><div class="dialog-actions"><button type="button" class="outline" id="editor-cancel">Hủy</button><button type="submit" class="primary">Lưu thay đổi</button></div></form>`,
    );
  $("#editor-cancel").onclick = () => dialog.close();
  $("#entity-form").onsubmit = async (event) => {
    event.preventDefault();
    const form = event.target,
      button = form.querySelector("button[type=submit]");
    button.disabled = true;
    try {
      const payload = {};
      for (const [key, type = "text"] of fields) {
        const el = form.elements.namedItem(key);
        let value =
          type === "checkbox"
            ? el.checked
            : type === "number"
              ? el.value === ""
                ? null
                : Number(el.value)
              : type === "cinemas-multiple"
                ? [...el.selectedOptions].map((o) => o.value)
                : el.value;
        if (type === "password" && !value) continue;
        if (type === "datetime-local")
          value = value ? new Date(value).toISOString() : null;
        if (key === "cast")
          value = value
            ? value
                .split(",")
                .map((v) => v.trim())
                .filter(Boolean)
            : [];
        const parts = key.split(".");
        if (parts.length === 2) (payload[parts[0]] ||= {})[parts[1]] = value;
        else payload[key] = value;
      }
      if (users && old) {
        payload.adminPassword = form.elements.adminPassword.value;
        payload.confirmUser = old.id;
        if (!confirm("Xác nhận cập nhật tài khoản và quyền truy cập?")) return;
      }
      const resource = users ? "users" : kind;
      await api(
        `/admin/${resource}${old ? "/" + encodeURIComponent(old.id || old.code) : ""}`,
        { method: old ? "PATCH" : "POST", body: JSON.stringify(payload) },
      );
      dialog.close();
      toast("Đã lưu thay đổi");
      await refresh();
    } catch (e) {
      $("#editor-error").textContent = e.message;
    } finally {
      button.disabled = false;
    }
  };
}
function revenueChart(days) {
  if (!days.length)
    return emptyState(
      "Chưa có doanh thu trong khoảng này",
      "Chọn khoảng ngày khác để xem các giao dịch đã xác nhận.",
      "chart",
    );
  if (days.length === 1) {
    const day = days[0];
    return `<div class="revenue-single" role="img" aria-label="Doanh thu ngày ${esc(day.date)}: ${money(day.revenue)}"><strong>${money(day.revenue)}</strong><div class="revenue-single-bar" style="--bar-height:${day.revenue > 0 ? "100%" : "2px"}"><span></span></div><span>${esc(day.date)}</span></div><details class="chart-data"><summary>Xem số liệu theo ngày</summary><div class="summary-line"><span>${esc(day.date)}</span><strong>${money(day.revenue)}</strong></div></details>`;
  }
  const width = 800,
    height = 220,
    pad = 24,
    min = Math.min(0, ...days.map((d) => d.revenue)),
    max = Math.max(1, ...days.map((d) => d.revenue)),
    range = max - min;
  const y = (v) => height - pad - ((v - min) / range) * (height - 2 * pad),
    x = (i) =>
      days.length === 1
        ? width / 2
        : pad + (i * (width - pad * 2)) / (days.length - 1);
  const points = days.map((d, i) => `${x(i)},${y(d.revenue)}`).join(" ");
  return `<div class="revenue-plot"><svg viewBox="0 0 ${width} ${height}" role="img" aria-label="Biểu đồ doanh thu ròng theo ngày">${[0, 0.5, 1].map((t) => `<line x1="${pad}" x2="${width - pad}" y1="${pad + t * (height - pad * 2)}" y2="${pad + t * (height - pad * 2)}" stroke="#303847"/>`).join("")}<polygon points="${x(0)},${y(0)} ${points} ${x(days.length - 1)},${y(0)}" fill="#e8bd7815"/><polyline points="${points}" fill="none" stroke="#e8bd78" stroke-width="3"/>${days.map((d, i) => `<circle cx="${x(i)}" cy="${y(d.revenue)}" r="4" fill="#e8bd78"><title>${esc(d.date)}: ${money(d.revenue)}</title></circle>`).join("")}</svg><div class="chart-axis"><span>${esc(days[0].date)}</span><span>Đỉnh ${money(max)}</span><span>${esc(days.at(-1).date)}</span></div></div><details class="chart-data"><summary>Xem số liệu theo ngày</summary>${days.map((d) => `<div class="summary-line"><span>${esc(d.date)}</span><strong>${money(d.revenue)}</strong></div>`).join("")}</details>`;
}
async function dashboardView() {
  const section = adminSection;
  adminShell(
    `<div class="admin-toolbar report-toolbar"><label>Từ ngày<input id="report-from" type="date"></label><label>Đến ngày<input id="report-to" type="date"></label><button class="outline" id="report-refresh">${icon("filter")} Xem báo cáo</button><button class="primary" id="report-export">${icon("download")} Xuất Excel</button></div><div id="dashboard-content">${loadingState()}</div>`,
  );
  const query = () =>
    new URLSearchParams({
      from: $("#report-from").value,
      to: $("#report-to").value,
    });
  let version = 0;
  const load = async () => {
    const current = ++version;
    $("#dashboard-content").innerHTML = loadingState();
    try {
      const params = query();
      const [d, recent] = await Promise.all([
        api("/admin/dashboard?" + params),
        api(
          "/admin/data/orders?size=5&sort=createdAt&direction=desc&" + params,
        ),
      ]);
      if (page !== "admin" || adminSection !== section || current !== version)
        return;
      const capacity = d.occupancy.reduce((n, o) => n + o.capacity, 0),
        sold = d.occupancy.reduce((n, o) => n + o.sold, 0),
        rate = capacity ? Math.round((sold * 100) / capacity) : 0;
      const composition = d.ticketSubtotal + d.snackRevenue,
        snackRate = composition ? (d.snackRevenue / composition) * 100 : 0;
      $("#dashboard-content").innerHTML = `<div class="metric-grid">${[
        ["Doanh thu ròng", money(d.revenue), "wallet", "Đã trừ tiền hoàn"],
        ["Vé hiệu lực", d.tickets, "ticket", "Thuộc đơn đã thanh toán"],
        ["Đơn thanh toán", d.orders, "receipt", "Gồm đơn đã hoàn"],
        ["Khách hàng", d.customers, "users", "Toàn hệ thống"],
        [
          "Bắp nước",
          money(d.snackRevenue),
          "food",
          "Trước ưu đãi và hoàn tiền",
        ],
        [
          "Lấp đầy",
          rate + "%",
          "seat",
          sold + " / " + capacity + " ghế theo lịch chiếu",
        ],
        ["Đã hoàn tiền", money(d.refunds), "undo", "Trong nhóm đơn đã chọn"],
        ["Cần đối soát", d.review, "alert", "Toàn hệ thống"],
      ]
        .map(
          ([label, value, name, note]) =>
            `<article class="metric"><div><span>${label}</span>${icon(name)}</div><strong>${value}</strong><small>${note}</small></article>`,
        )
        .join("")}</div>
      <div class="dashboard-grid"><section class="panel revenue-panel"><div class="section-inline"><h2>Doanh thu theo thời gian</h2><span class="chart-key">Ròng / VND</span></div><p class="muted">Theo ngày thanh toán; trừ khoản hoàn gắn với đơn.</p>${revenueChart(d.days)}</section><section class="panel"><h2>Cơ cấu giá trị đơn</h2><p class="muted">Trước ưu đãi và hoàn tiền</p>${composition ? `<div class="composition-ring" style="--share:${snackRate}%"><div><span>Tổng giá trị</span><strong>${money(composition)}</strong></div></div><div class="summary-line"><span><i class="legend-dot"></i> Vé xem phim</span><strong>${money(d.ticketSubtotal)}</strong></div><div class="summary-line"><span><i class="legend-dot snack"></i> Bắp nước</span><strong>${money(d.snackRevenue)}</strong></div><div class="summary-line"><span>Ưu đãi đã dùng</span><strong>${money(d.discountTotal)}</strong></div>` : emptyState("Chưa có đơn thanh toán", "Cơ cấu doanh thu sẽ xuất hiện khi có giao dịch.", "wallet")}</section></div>
      <div class="dashboard-grid"><section class="panel"><h2>Phim bán chạy</h2>${
        d.movies.length
          ? `<div class="top-movies">${d.movies
              .slice(0, 5)
              .map(
                (m, i) =>
                  `<div><span class="rank">${String(i + 1).padStart(2, "0")}</span><div><strong>${esc(m.title || "Tên phim chưa cập nhật")}</strong><small>${m.tickets} vé hiệu lực</small></div><b>${money(m.revenue)}</b></div>`,
              )
              .join("")}</div>`
          : emptyState(
              "Chưa có phim bán vé",
              "Bảng xếp hạng dựa trên vé đã thanh toán.",
              "film",
            )
      }</section><section class="panel"><h2>Đơn đặt gần đây</h2>${recent.rows.length ? recent.rows.map((o) => `<div class="recent-order"><div><strong>${esc(o.movie?.title || "Tên phim chưa cập nhật")}</strong><small>${date(o.createdAt)}</small>${copyId(o.id)}</div><div>${badge(o.status, stateLabel(o.status, "orders"))}<strong class="money">${money(o.total)}</strong></div></div>`).join("") : emptyState("Chưa có đơn trong khoảng này", "Đơn mới sẽ được cập nhật tại đây.", "receipt")}</section></div>
      <section class="panel"><h2>Tỷ lệ lấp đầy theo suất chiếu</h2>${d.occupancy.length ? `<div class="table-scroll"><table class="data-table"><thead><tr><th>Phòng</th><th>Suất chiếu</th><th>Ghế bán / tổng</th><th>Lấp đầy</th></tr></thead><tbody>${d.occupancy.map((o) => `<tr><td>${esc(o.room)}</td><td>${date(o.startAt)}</td><td>${o.sold}/${o.capacity}</td><td><div class="occupancy"><meter min="0" max="100" value="${o.rate}"></meter><span>${o.rate}%</span></div></td></tr>`).join("")}</tbody></table></div>` : emptyState("Chưa có suất chiếu", "Chọn khoảng thời gian khác để xem lịch chiếu.", "calendar")}</section>`;
    } catch (e) {
      if ($("#dashboard-content") && current === version)
        $("#dashboard-content").innerHTML = uiError(e.message);
    }
  };
  $("#report-refresh").onclick = load;
  $("#report-export").onclick = () =>
    downloadFile(
      "/admin/report.xlsx?" + query(),
      "CineVerse-report.xlsx",
    ).catch(toast);
  await load();
}
async function refundDialog(order, refresh) {
  const dialog = modal(
    "Tạo yêu cầu hoàn tiền Sandbox",
    `<p>Đơn ${esc(order.id)} · Còn tối đa ${money(order.total - (order.refundedAmount || 0))}</p><form id="refund-form"><label class="field">Số tiền (₫)<input name="amount" type="number" min="1" max="${order.total - (order.refundedAmount || 0)}" value="${order.total - (order.refundedAmount || 0)}" required></label><label class="field">Lý do<input name="reason" maxlength="200" required></label><p role="alert" id="refund-error"></p><button class="primary">Tạo yêu cầu để duyệt</button></form>`,
  );
  $("#refund-form").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const value = Object.fromEntries(new FormData(e.target));
      await api("/admin/refunds", {
        method: "POST",
        body: JSON.stringify({
          ...value,
          amount: Number(value.amount),
          bookingId: order.id,
        }),
      });
      dialog.close();
      toast(
        "Đã tạo yêu cầu. Mở Hoàn tiền & đối soát để xác nhận bằng mật khẩu quản trị.",
      );
      await refresh();
    } catch (e) {
      $("#refund-error").textContent = e.message;
    }
  };
}
async function executeRefund(refund, refresh) {
  const dialog = modal(
    "Xác nhận hoàn tiền VNPay Sandbox",
    `<p>${money(refund.amount)} · ${esc(refund.reason)}</p><p>Nhập chính xác mã yêu cầu: <strong>${esc(refund.id)}</strong></p><form id="execute-refund"><label class="field">Mã xác nhận<input name="confirmRefund" required></label><label class="field">Mật khẩu quản trị<input name="password" type="password" autocomplete="current-password" required></label><p role="alert" id="refund-error"></p><button class="primary">Xác nhận gửi VNPay</button></form>`,
  );
  $("#execute-refund").onsubmit = async (e) => {
    e.preventDefault();
    const button = e.target.querySelector("button");
    button.disabled = true;
    try {
      await api(`/admin/refunds/${refund.id}/execute`, {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(new FormData(e.target))),
      });
      dialog.close();
      toast(
        "Đã ghi nhận yêu cầu. Kiểm tra trạng thái; không gửi lại khi đang xử lý.",
      );
      await refresh();
    } catch (e) {
      $("#refund-error").textContent = e.message;
      button.disabled = false;
    }
  };
}
async function roomLayoutView() {
  const rooms = await allAdminRows("rooms"),
    seats = await allAdminRows("seats");
  adminShell(
    `<div class="admin-toolbar"><label>Phòng<select id="layout-room">${rooms.map((r) => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join("")}</select></label><button class="outline" id="layout-add">Thêm ghế</button><button class="primary" id="layout-save">Lưu sơ đồ</button></div><p class="muted">Hàng/cột bắt đầu từ 0. Không xóa ghế cũ; chuyển thành lối đi hoặc bảo trì. Ghế gắn đơn hiệu lực được bảo vệ.</p><div id="layout-table"></div><p id="layout-error" role="alert"></p>`,
  );
  let current = [];
  const render = () => {
    $("#layout-table").innerHTML =
      `<div class="table-scroll"><table class="data-table layout-editor"><thead><tr><th>Nhãn</th><th>Hàng</th><th>Cột</th><th>Loại</th><th>Bảo trì</th></tr></thead><tbody>${current.map((r, i) => `<tr data-layout-row="${i}"><td><input data-field="label" value="${esc(r.label)}" ${r.id ? "readonly" : ""}></td><td><input data-field="row" type="number" min="0" max="29" value="${r.row}"></td><td><input data-field="column" type="number" min="0" max="29" value="${r.column}"></td><td><select data-field="type">${["STANDARD", "VIP", "COUPLE", "AISLE"].map((t) => `<option value="${t}" ${t === r.type ? "selected" : ""}>${stateLabel(t)}</option>`).join("")}</select></td><td><input data-field="maintenance" type="checkbox" ${r.maintenance ? "checked" : ""}></td></tr>`).join("")}</tbody></table></div>`;
  };
  const collect = () => {
    document
      .querySelectorAll("[data-layout-row]")
      .forEach((row) =>
        row
          .querySelectorAll("[data-field]")
          .forEach(
            (el) =>
              (current[Number(row.dataset.layoutRow)][el.dataset.field] =
                el.type === "checkbox"
                  ? el.checked
                  : el.type === "number"
                    ? Number(el.value)
                    : el.value),
          ),
      );
  };
  const change = () => {
    current = seats
      .filter((s) => s.roomId === $("#layout-room").value)
      .map((s) => ({ ...s }));
    render();
  };
  $("#layout-room").onchange = change;
  $("#layout-add").onclick = () => {
    collect();
    current.push({
      label: "",
      row: Math.max(0, ...current.map((s) => s.row)) + 1,
      column: 0,
      type: "STANDARD",
      maintenance: false,
    });
    render();
  };
  $("#layout-save").onclick = async () => {
    collect();
    if (!confirm("Lưu thay đổi sơ đồ phòng?")) return;
    try {
      await api(
        `/admin/rooms/${encodeURIComponent($("#layout-room").value)}/seats`,
        { method: "PUT", body: JSON.stringify({ seats: current }) },
      );
      toast("Đã lưu sơ đồ");
    } catch (e) {
      $("#layout-error").textContent = e.message;
    }
  };
  change();
}
