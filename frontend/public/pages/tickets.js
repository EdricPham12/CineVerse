const bookingStatus = (status) => stateLabel(status, "orders");
function ticketPresentation(b) {
  if (b.status !== "CONFIRMED")
    return {
      title: "Chi tiết đơn đặt",
      label: bookingStatus(b.status),
      state: b.status,
    };
  if (b.tickets?.length && b.tickets.every((t) => t.usedAt))
    return {
      title: "Buổi chiếu đã được ghi dấu",
      label: "Đã sử dụng",
      state: "SUCCESS",
    };
  const past =
    Date.parse(b.startAt) + (b.movie.duration || 0) * 60000 < Date.now();
  return past
    ? {
        title: "Buổi chiếu đã kết thúc",
        label: "Suất chiếu đã qua",
        state: "EXPIRED",
      }
    : {
        title:
          Date.parse(b.startAt) <= Date.now()
            ? "Buổi chiếu đang diễn ra"
            : "Một buổi chiếu đang chờ bạn",
        label:
          Date.parse(b.startAt) <= Date.now() ? "Đang chiếu" : "Vé sắp xem",
        state: "ACTIVE",
      };
}
let ticketAssetUrls = [];
window.releaseTicketAssets = () => {
  ticketAssetUrls.forEach(URL.revokeObjectURL);
  ticketAssetUrls = [];
};
async function apiFile(path) {
  const response = await fetch("/api" + path, {
    credentials: "same-origin",
    headers: session?.token ? { Authorization: "Bearer " + session.token } : {},
  });
  if (!response.ok) {
    let value;
    try {
      value = await response.json();
    } catch {}
    throw new Error(value?.error || "Không tải được tài liệu");
  }
  return response;
}
async function downloadFile(path, name) {
  const response = await apiFile(path),
    blob = await response.blob(),
    url = URL.createObjectURL(blob),
    link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function bookingsPage() {
  if (!session) return navigate("login");
  const list = await api("/bookings");
  const classify = (b) =>
    b.status === "REFUNDED" || b.status === "CANCELLED"
      ? "cancelled"
      : b.status === "EXPIRED"
        ? "expired"
        : b.status !== "CONFIRMED"
          ? "pending"
          : b.tickets.length && b.tickets.every((t) => t.usedAt)
            ? "used"
            : Date.parse(b.startAt) + (b.movie.duration || 0) * 60000 <
                Date.now()
              ? "past"
              : "upcoming";
  layout(
    `<section class="orders-page"><div class="eyebrow">CineVerse / Bộ sưu tập trải nghiệm</div><h1>Vé và đơn đặt của tôi</h1><div class="order-tools"><input id="order-search" type="search" placeholder="Tìm phim, mã đơn, ghế..." aria-label="Tìm đơn"><select id="order-filter" aria-label="Lọc vé"><option value="all">Tất cả</option><option value="upcoming">Sắp xem</option><option value="past">Đã xem</option><option value="used">Đã sử dụng</option><option value="pending">Chờ thanh toán / giữ ghế</option><option value="cancelled">Đã hủy / hoàn tiền</option><option value="expired">Hết hạn</option></select></div><div class="orders-list" id="order-list"></div></section>`,
  );
  const render = () => {
    const query = fold($("#order-search").value),
      filter = $("#order-filter").value,
      rows = list.filter(
        (b) =>
          (filter === "all" || classify(b) === filter) &&
          fold(`${b.movie.title} ${b.id} ${b.seatIds.join(" ")}`).includes(
            query,
          ),
      );
    $("#order-list").innerHTML = rows.length
      ? rows
          .map(
            (b) =>
              `<article class="order-card"><img class="order-poster" src="${esc(b.movie.poster || "/assets/poster-fallback.svg")}" alt=""><div class="order-main"><h2>${esc(b.movie.title)}</h2><p>${date(b.startAt)} · ${esc(b.room)} · ${b.seatIds.map(esc).join(", ")}</p>${badge(ticketPresentation(b).state, ticketPresentation(b).label)}<strong>${money(b.total)}</strong></div><button class="outline" data-booking="${esc(b.id)}">Xem chi tiết ↗</button></article>`,
          )
          .join("")
      : emptyState(
          "Chưa có vé phù hợp",
          "Đổi bộ lọc hoặc tìm tên phim, mã đơn và ghế.",
          "ticket",
        );
    document.querySelectorAll("[data-booking]").forEach(
      (button) =>
        (button.onclick = () => {
          booking = { id: button.dataset.booking };
          navigate("ticket");
        }),
    );
  };
  $("#order-search").oninput = render;
  $("#order-filter").onchange = render;
  render();
}
async function ticketPage() {
  if (!session) return navigate("login");
  if (!booking) return navigate("bookings");
  booking = await api("/bookings/" + encodeURIComponent(booking.id));
  const b = booking,
    customer = b.customer || session.user,
    presentation = ticketPresentation(b);
  layout(
    `<section class="ticket-page"><div class="ticket-page-heading"><div class="eyebrow">CINEVERSE / ${esc(b.id)}</div><h1>${presentation.title}</h1></div><article class="ticket-sheet"><div class="ticket-cover"><img src="${esc(b.movie.poster || "/assets/poster-fallback.svg")}" alt="Poster ${esc(b.movie.title)}"><div><span class="ticket-overline">CINEVERSE · E-TICKET</span><h2>${esc(b.movie.title)}</h2><p>${esc(b.movie.genre)} · ${b.movie.duration} phút · ${esc(b.movie.rating)}</p>${badge(presentation.state, presentation.label)}</div></div><div class="ticket-facts">${[
      ["Rạp", b.cinema || "CineVerse"],
      ["Phòng", b.room],
      ["Suất chiếu", date(b.startAt)],
      ["Ghế", b.seatIds.join(", ")],
      ["Người đặt", customer.name],
      ["Email", customer.email],
      ["Điện thoại", customer.phone || "Chưa cập nhật"],
      ["Thanh toán", b.confirmedAt ? date(b.confirmedAt) : "Chưa xác nhận"],
    ]
      .map(
        ([label, value]) =>
          `<div><span>${label}</span><strong>${esc(value)}</strong></div>`,
      )
      .join(
        "",
      )}</div>${b.tickets.length ? `<div class="ticket-codes"><h3>Xuất trình mã vạch tại quầy</h3><p>Chỉ sử dụng trong khung giờ của suất chiếu. Mỗi ghế có mã riêng và chỉ dùng một lần.</p>${b.tickets.map((t) => `<section class="ticket-code"><div class="ticket-code-head"><span>GHẾ ${esc(t.seat)}</span><strong>${esc(t.code)}</strong></div><div class="ticket-art"><img class="ticket-barcode" data-ticket-art="barcode" data-code="${esc(t.code)}" alt="Đang tải barcode Code 128"></div><p data-art-error="${esc(t.code)}" role="alert"></p><div class="ticket-code-state">${t.usedAt ? "Đã kiểm vé · " + date(t.usedAt) : presentation.state === "EXPIRED" ? "Suất chiếu đã qua" : "Chưa sử dụng"}</div></section>`).join("")}</div>` : ""}<div class="ticket-total"><div><h3>Chi tiết thanh toán</h3>${(b.items || []).map((i) => `<div class="ticket-price"><span>Ghế ${esc(i.seat)}</span><strong>${money(i.unitPrice)}</strong></div>`).join("")}${(b.snackItems || []).map((i) => `<div class="ticket-price"><span>${esc(i.name)} ×${i.quantity}</span><strong>${money(i.unitPrice * i.quantity)}</strong></div>`).join("")}${b.voucher && b.discount ? `<div class="ticket-price"><span>Voucher ${esc(b.voucher)}</span><strong>−${money(b.discount)}</strong></div>` : ""}${b.refundedAmount ? `<div class="ticket-price"><span>Đã hoàn</span><strong>${money(b.refundedAmount)}</strong></div>` : ""}</div><div class="ticket-grand"><span>Tổng cộng</span><strong>${money(b.total)}</strong></div></div><p class="ticket-note">Mã đơn ${esc(b.id)} · Bắp nước: ${!b.snackItems?.length ? "Không kèm món" : b.snacksDeliveredAt ? "Đã giao lúc " + date(b.snacksDeliveredAt) : "Chưa giao"}</p></article><div class="ticket-actions">${b.status === "CONFIRMED" ? `<button class="primary" id="ticket-pdf">${icon("download")} Tải vé PDF</button><button class="outline" id="ticket-print">${icon("receipt")} In vé</button><button class="outline" id="ticket-email">${icon("mail")} Gửi vé qua Gmail</button><button class="outline" id="reload-codes">${icon("scan")} Tải lại mã vé</button>` : ""}${b.status === "AWAITING_PAYMENT" ? '<button class="primary" id="pending-pay">Tiếp tục thanh toán</button><button class="outline" id="reconcile">Kiểm tra VNPay</button>' : ""}${["PENDING", "AWAITING_PAYMENT"].includes(b.status) ? '<button class="outline" id="pending-cancel">Hủy đơn chưa thanh toán</button>' : ""}</div><p id="ticket-feedback" role="status">${b.emailStatus?.map((m) => `Email: ${m.status === "SENT" ? "Gmail đã tiếp nhận" : m.status === "FAILED" ? "Gửi thất bại, bạn có thể thử lại" : "Đang chờ gửi"}`).join(" · ") || ""}</p></section>`,
  );
  const pollMail = () => {
    clearInterval(timer);
    timer = setInterval(async () => {
      if (page !== "ticket") return;
      try {
        const updated = await api("/bookings/" + encodeURIComponent(b.id));
        const states = updated.emailStatus || [];
        if ($("#ticket-feedback"))
          $("#ticket-feedback").textContent = states
            .map((m) =>
              m.status === "SENT"
                ? "Gmail đã tiếp nhận email vé"
                : m.status === "FAILED"
                  ? "Gửi email thất bại. Bạn có thể thử gửi lại."
                  : "Email đang được gửi",
            )
            .join(" · ");
        if (!states.some((m) => ["PENDING", "SENDING"].includes(m.status)))
          clearInterval(timer);
      } catch {
        clearInterval(timer);
      }
    }, 5000);
  };
  if (b.emailStatus?.some((m) => ["PENDING", "SENDING"].includes(m.status)))
    pollMail();
  const loadCodes = async () => {
    window.releaseTicketAssets();
    for (const img of document.querySelectorAll("[data-ticket-art]")) {
      const code = img.dataset.code;
      try {
        const response = await apiFile(
            `/tickets/${encodeURIComponent(code)}/${img.dataset.ticketArt}`,
          ),
          type = response.headers.get("content-type") || "";
        if (!type.startsWith("image/"))
          throw new Error("Máy chủ không trả ảnh mã vé");
        const url = URL.createObjectURL(await response.blob());
        ticketAssetUrls.push(url);
        img.src = url;
        img.alt = "Mã vạch Code 128 · " + code;
        img.hidden = false;
        document.querySelector(
          `[data-art-error="${CSS.escape(code)}"]`,
        ).textContent = "";
      } catch (e) {
        img.hidden = true;
        document.querySelector(
          `[data-art-error="${CSS.escape(code)}"]`,
        ).textContent = e.message + " · Bạn vẫn có thể dùng mã chữ tại quầy.";
      }
    }
  };
  $("#reload-codes")?.addEventListener("click", loadCodes);
  $("#ticket-pdf")?.addEventListener("click", () =>
    downloadFile(`/bookings/${b.id}/pdf`, `CineVerse-${b.id}.pdf`).catch(toast),
  );
  $("#ticket-print")?.addEventListener("click", () => window.print());
  $("#ticket-email")?.addEventListener("click", async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    try {
      const result = await api(`/bookings/${b.id}/email`, {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
        body: "{}",
      });
      $("#ticket-feedback").textContent = result.message;
      pollMail();
    } catch (e) {
      toast(e);
    } finally {
      button.disabled = false;
    }
  });
  $("#pending-pay")?.addEventListener("click", async () => {
    try {
      location.href = (await api(`/bookings/${b.id}/payment-url`)).paymentUrl;
    } catch (e) {
      toast(e);
    }
  });
  $("#pending-cancel")?.addEventListener("click", async () => {
    if (!confirm("Hủy đơn chưa thanh toán và trả ghế?")) return;
    try {
      await api(`/bookings/${b.id}/cancel`, { method: "POST", body: "{}" });
      navigate("ticket");
    } catch (e) {
      toast(e);
    }
  });
  $("#reconcile")?.addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    try {
      await api(`/bookings/${b.id}/reconcile`, { method: "POST", body: "{}" });
      navigate("ticket");
    } catch (e) {
      toast(e);
      if ($("#reconcile")) $("#reconcile").disabled = false;
    }
  });
  await loadCodes();
}
async function paymentPage() {
  if (!session) {
    sessionStorage.setItem("cinema-return-booking", booking?.id || "");
    return navigate("login");
  }
  if (!booking) return navigate("bookings");
  const b = await api("/bookings/" + encodeURIComponent(booking.id));
  const paid = b.status === "CONFIRMED",
    waiting = b.status === "AWAITING_PAYMENT";
  layout(
    `<section class="panel payment-result"><div class="result-icon">${icon(paid ? "check" : waiting ? "clock" : "alert")}</div><div class="eyebrow">CINEVERSE / KẾT QUẢ THANH TOÁN</div><h1>${paid ? "Thanh toán đã được xác nhận" : waiting ? "Đang chờ VNPay xác nhận" : bookingStatus(b.status)}</h1><p>${paid ? "Vé đã sẵn sàng. Hẹn gặp bạn tại rạp!" : waiting ? "Kết quả được xác nhận từ IPN hoặc truy vấn VNPay, không dựa vào chuyển hướng trình duyệt." : "Nếu đã bị trừ tiền, hãy liên hệ rạp để đối soát. Không thanh toán lại khi chưa rõ kết quả."}</p><h2>${esc(b.movie.title)}</h2><p>${date(b.startAt)} · ${esc(b.room)} · Ghế ${b.seatIds.map(esc).join(", ")}</p><strong class="total">${money(b.total)}</strong><p>Mã đơn ${esc(b.id)}</p><button class="primary" id="result-ticket">${paid ? "Xem vé điện tử" : "Xem chi tiết đơn"}</button>${waiting ? '<button class="outline" id="result-query">Truy vấn VNPay</button>' : ""}<p id="result-feedback" role="status"></p></section>`,
  );
  $("#result-ticket").onclick = () => navigate("ticket");
  $("#result-query")?.addEventListener("click", async (e) => {
    e.currentTarget.disabled = true;
    try {
      await api(`/bookings/${b.id}/reconcile`, { method: "POST", body: "{}" });
      navigate("payment");
    } catch (e) {
      $("#result-feedback").textContent = e.message;
      if ($("#result-query")) $("#result-query").disabled = false;
    }
  });
  if (waiting)
    timer = setInterval(async () => {
      try {
        const current = await api("/bookings/" + encodeURIComponent(b.id));
        if (page === "payment" && current.status !== b.status)
          navigate("payment");
      } catch {}
    }, 5000);
}
