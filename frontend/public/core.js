const $ = (s) => document.querySelector(s);
let movies = [],
  showtimes = [],
  seatData = null,
  selected = new Set(),
  activeMovie = null,
  activeShow = null,
  // Phiên đăng nhập chỉ tồn tại trong phiên trình duyệt hiện tại.
  session = JSON.parse(sessionStorage.getItem("cinema-session") || "null"),
  page = "home",
  booking = null,
  timer = null;
const money = (n) => new Intl.NumberFormat("vi-VN").format(n) + "\u00a0₫";
const date = (s) =>
  new Date(s).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
async function api(path, options = {}) {
  const r = await fetch("/api" + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(session?.token ? { Authorization: "Bearer " + session.token } : {}),
      ...(options.headers || {}),
    },
  });
  const v = await r.json();
  if (!r.ok) {
    if (r.status === 401) {
      session = null;
      sessionStorage.removeItem("cinema-session");
    }
    throw Object.assign(new Error(v.error || "Có lỗi xảy ra"), {
      status: r.status,
    });
  }
  return v;
}

// Dùng thông báo tiếng Việt cho validation gốc của trình duyệt trên mọi form.
document.addEventListener(
  "input",
  (event) => event.target.setCustomValidity?.(""),
  true,
);
document.addEventListener(
  "change",
  (event) => event.target.setCustomValidity?.(""),
  true,
);
document.addEventListener(
  "invalid",
  (event) => {
    const input = event.target,
      v = input.validity;
    const labels = {
      name: "họ tên",
      email: "email",
      password: "mật khẩu",
      confirmPassword: "mật khẩu xác nhận",
      oldPassword: "mật khẩu hiện tại",
      phone: "số điện thoại",
      code: input.closest("#checkin-form") ? "mã vé" : "mã OTP",
      title: "tên phim",
      room: "phòng chiếu",
      startAt: "giờ chiếu",
    };
    let message;
    if (v.valueMissing)
      message = `Vui lòng nhập ${labels[input.name] || "thông tin bắt buộc"}.`;
    else if (v.typeMismatch)
      message =
        input.type === "email"
          ? "Vui lòng nhập địa chỉ email hợp lệ."
          : "Thông tin không đúng định dạng.";
    else if (v.patternMismatch)
      message =
        input.name === "code"
          ? "Mã OTP phải gồm đúng 6 chữ số."
          : input.name === "phone"
            ? "Vui lòng nhập số điện thoại Việt Nam hợp lệ."
            : "Thông tin không đúng định dạng yêu cầu.";
    else if (v.tooShort)
      message = `Vui lòng nhập ít nhất ${input.minLength} ký tự.`;
    else if (v.tooLong)
      message = `Chỉ được nhập tối đa ${input.maxLength} ký tự.`;
    else if (v.rangeUnderflow)
      message = `Giá trị phải từ ${input.min} trở lên.`;
    else if (v.rangeOverflow)
      message = `Giá trị không được vượt quá ${input.max}.`;
    else if (v.stepMismatch || v.badInput)
      message = "Vui lòng nhập giá trị hợp lệ.";
    if (message) input.setCustomValidity(message);
  },
  true,
);
function toast(e) {
  const x = document.createElement("div");
  x.className = "toast";
  x.setAttribute("role", e instanceof Error ? "alert" : "status");
  x.innerHTML =
    icon(e instanceof Error ? "alert" : "check") +
    "<span>" +
    esc(e.message || e) +
    "</span>";
  document.body.append(x);
  setTimeout(() => x.remove(), 4000);
}
function layout(content) {
  if (
    page === "settings" &&
    workspaceRole &&
    session?.user.role !== "CUSTOMER"
  ) {
    const admin = workspaceRole === "ADMIN";
    return workspaceLayout({
      role: workspaceRole,
      title: "Hồ sơ cá nhân",
      active: "account",
      nav: admin ? adminNavigation() : staffNavigation(),
      content,
      onSelect: (id) => {
        if (admin) {
          adminSection = id;
          navigate("admin");
        } else navigate("checkin", { desk: id });
      },
    });
  }
  workspaceRole = null;
  document.body.classList.remove("workspace-mode");
  document.body.dataset.view = page;
  $("#app").className = "";
  $("#app").innerHTML =
    `<header class="top"><nav class="nav shell" aria-label="Điều hướng chính"><a class="brand" href="#" data-page="home">Cine<span>Verse</span></a><div class="links"><button data-page="home">Khám phá phim</button><button data-page="cinema">Rạp & nội quy</button>${session ? `<button data-page="bookings">Vé của tôi</button><details class="account-menu"><summary>${esc(session.user.name)}</summary><div class="account-popover"><button data-page="settings">Hồ sơ & thông báo</button>${session.user.role === "STAFF" ? '<button data-page="checkin">Ki\u1ec3m v\u00e9</button>' : ""}${session.user.role === "ADMIN" ? '<button data-page="admin">Quản trị</button>' : ""}<button id="logout">Đăng xuất</button></div></details>` : '<button data-page="login">Đăng nhập</button>'}</div></nav></header><main class="shell">${page === "home" ? "" : backControl()}${content}</main><footer class="footer"><div><strong>CineVerse</strong><small>Mỗi bộ phim, một trải nghiệm.<br>Khám phá · Chọn ghế · Tận hưởng</small></div><div><small>Lịch chiếu và giá vé minh họa<br>Thanh toán qua VNPay · Xác minh Gmail OTP</small></div></footer>`;
  bindPageActions();
  bookingClock();
}
function bindPageActions() {
  document.querySelectorAll("[data-page]").forEach(
    (x) =>
      (x.onclick = (e) => {
        e.preventDefault();
        navigate(x.dataset.page);
      }),
  );
  $("#logout")?.addEventListener("click", async () => {
    try {
      await api("/auth/logout", { method: "POST", body: "{}" });
    } catch (e) {
      toast(e);
      return;
    }
    session = null;
    resetNavigationHistory();
    sessionStorage.removeItem("cinema-session");
    navigate("home");
  });
}

function saveDraft() {
  if (!activeShow) return;
  sessionStorage.setItem(
    "cinema-draft",
    JSON.stringify({
      movieId: activeMovie,
      showtimeId: activeShow,
      seats: [...selected],
      snacks: [...orderExtras.snacks],
      voucher: orderExtras.voucher,
      savedAt: Date.now(),
    }),
  );
}
async function restoreBooking() {
  let draft;
  try {
    draft = JSON.parse(sessionStorage.getItem("cinema-draft") || "null");
  } catch {
    return false;
  }
  if (!draft || Date.now() - draft.savedAt > 3600000) return false;
  try {
    if (!movies.length) movies = await api("/movies");
    const data = await api(
      `/showtimes/${encodeURIComponent(draft.showtimeId)}/seats`,
    );
    if (new Date(data.showtime.startAt) <= new Date())
      throw new Error("Suất chiếu đã hết hạn");
    activeShow = data.showtime.id;
    activeMovie = data.showtime.movieId;
    seatData = data;
    selected = new Set(
      draft.seats.filter((id) =>
        data.seats.some(
          (s) => s.id === id && ["AVAILABLE", "HELD_BY_YOU"].includes(s.status),
        ),
      ),
    );
    orderExtras = {
      snacks: new Map(draft.snacks || []),
      voucher: draft.voucher || "",
    };
    return true;
  } catch {
    sessionStorage.removeItem("cinema-draft");
    return false;
  }
}
document.addEventListener(
  "error",
  (event) => {
    const img = event.target;
    if (img.dataset?.ticketArt) {
      img.hidden = true;
      const notice = document.querySelector(
        `[data-art-error="${CSS.escape(img.dataset.code)}"]`,
      );
      if (notice)
        notice.textContent =
          "Không hiển thị được ảnh mã vé. Dùng mã chữ hoặc tải lại.";
      return;
    }
    if (
      img.tagName === "IMG" &&
      !img.src.endsWith("/assets/poster-fallback.svg")
    ) {
      img.removeAttribute("onerror");
      img.style.display = "";
      img.src = "/assets/poster-fallback.svg";
    }
  },
  true,
);
