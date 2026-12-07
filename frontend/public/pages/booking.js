const snackArtIndex = {
  popcorn: 0,
  caramel: 1,
  cola: 2,
  combo: 3,
  "combo-duo": 4,
  chicken: 5,
  hotdog: 6,
  cake: 7,
  nachos: 8,
};
// Chọn bắp nước: khách có thể thêm món hoặc bỏ qua trước khi xem vé.
let orderExtras = { snacks: new Map(), voucher: "" };
function orderPayload() {
  return {
    showtimeId: seatData.showtime.id,
    seatIds: [...selected].sort(),
    snacks: [...orderExtras.snacks]
      .filter(([, quantity]) => quantity > 0)
      .map(([id, quantity]) => ({ id, quantity })),
    voucher: orderExtras.voucher,
  };
}

async function snackPage() {
  if (!seatData || !selected.size) return navigate("seats");
  if (!session) return navigate("login");
  const extras = await api("/extras");
  let changed = false;
  for (const [id, quantity] of orderExtras.snacks) {
    const item = extras.concessions.find((i) => i.id === id),
      limit = item ? Math.min(20, item.available ?? 20) : 0;
    if (quantity > limit) {
      changed = true;
      if (limit > 0) orderExtras.snacks.set(id, limit);
      else orderExtras.snacks.delete(id);
    }
  }
  if (changed) {
    saveDraft();
    toast(
      "Một số món đã ngừng bán hoặc thay đổi tồn kho; lựa chọn đã được cập nhật.",
    );
  }

  const show = seatData.showtime;
  const movie = movies.find((item) => item.id === show.movieId);
  const seats = seatData.seats.filter((item) => selected.has(item.id));
  const seatTotal = seats.reduce((sum, item) => sum + item.price, 0);
  layout(`
     
     <div class="booking-steps"><span>01 Chọn ghế</span><strong>02 Bắp nước</strong><span>03 Kiểm tra vé</span></div>
     <header class="snack-page-head"><div><div class="eyebrow">THÊM MÓN TÙY THÍCH</div><h1>Bắp nước cho buổi chiếu?</h1><p>Chọn món bạn thích, hoặc bỏ qua để tiếp tục với vé xem phim.</p></div><div class="snack-show"><b>${esc(movie?.title || "Phim")}</b><span>${date(show.startAt)} · ${esc(show.room)} · Ghế ${seats.map((item) => esc(item.id)).join(", ")}</span></div></header>
     <div class="snack-layout">
       <section class="snack-menu"><div class="snack-grid">${extras.concessions.map((item, index) => `<article class="snack-card"><div class="snack-image" style="background-position:${((snackArtIndex[item.id] ?? 0) % 3) * 50}% ${Math.floor((snackArtIndex[item.id] ?? 0) / 3) * 50}%"></div><div class="snack-body"><small>${esc(item.category)}</small><strong>${esc(item.name)}</strong><p>${esc(item.description)}</p><div class="snack-bottom"><b>${money(item.price)}</b><div class="snack-quantity"><button type="button" data-snack-adjust="${esc(item.id)}" data-delta="-1" aria-label="Giảm ${esc(item.name)}">−</button><span data-snack-count="${esc(item.id)}">${orderExtras.snacks.get(item.id) || 0}</span><button type="button" data-snack-adjust="${esc(item.id)}" data-delta="1" aria-label="Thêm ${esc(item.name)}">+</button></div></div></div></article>`).join("")}</div></section>
       <aside class="snack-sidebar"><span class="side-kicker">ĐƠN CỦA BẠN</span><h2>${esc(movie?.title || "Phim")}</h2><p>${date(show.startAt)} · Ghế ${seats.map((item) => esc(item.id)).join(", ")}</p><div class="review-row"><span>Vé (${seats.length})</span><strong>${money(seatTotal)}</strong></div><div class="review-row"><span>Món đã chọn</span><strong id="snack-picked">—</strong></div><div class="review-total"><span>Tạm tính</span><strong id="snack-total">${money(seatTotal)}</strong></div><button class="primary full" id="continue-snacks">Tiếp tục xem vé →</button><button class="skip-snacks" id="skip-snacks">Không thêm món</button></aside>
     </div>`);
  document
    .querySelector(".snack-menu")
    .insertAdjacentHTML(
      "afterbegin",
      `<div class="order-tools"><input id="snack-search" type="search" placeholder="Tìm món hoặc combo" aria-label="Tìm món"><select id="snack-category" aria-label="Danh mục"><option value="">Tất cả danh mục</option>${[...new Set(extras.concessions.map((i) => i.category))].map((c) => `<option>${esc(c)}</option>`).join("")}</select></div>`,
    );
  const cards = [...document.querySelectorAll(".snack-card")];
  extras.concessions.forEach((item, index) => {
    const card = cards[index];
    if (item.image || snackArtIndex[item.id] === undefined)
      card.querySelector(".snack-image").innerHTML =
        `<img src="${esc(item.image || "/assets/poster-fallback.svg")}" alt="${esc(item.name)}" loading="lazy">`;
    card
      .querySelector(".snack-body>p")
      .insertAdjacentHTML(
        "afterend",
        `<small class="snack-stock">${item.available === null ? "Có sẵn" : item.available > 0 ? "Còn " + item.available + " phần" : "Tạm hết hàng"}</small>`,
      );
    if (item.available === 0) {
      card.querySelector('[data-delta="1"]').disabled = true;
      orderExtras.snacks.delete(item.id);
    }
  });
  const filter = () =>
    cards.forEach((card, i) => {
      const item = extras.concessions[i];
      card.hidden =
        !!(
          $("#snack-category").value &&
          item.category !== $("#snack-category").value
        ) ||
        !item.name
          .toLowerCase()
          .includes($("#snack-search").value.toLowerCase());
    });
  $("#snack-search").oninput = filter;
  $("#snack-category").onchange = filter;
  const update = () => {
    saveDraft();
    const picked = extras.concessions.filter((item) =>
      orderExtras.snacks.get(item.id),
    );
    const snackTotal = picked.reduce(
      (sum, item) => sum + item.price * orderExtras.snacks.get(item.id),
      0,
    );
    $("#snack-picked").textContent = picked.length
      ? picked
          .map((item) => `${item.name} ×${orderExtras.snacks.get(item.id)}`)
          .join(", ")
      : "Chưa chọn";
    $("#snack-total").textContent = money(seatTotal + snackTotal);
  };
  $("#continue-snacks").onclick = () => navigate("review");
  $("#skip-snacks").onclick = () => {
    orderExtras.snacks.clear();
    orderExtras.voucher = "";
    navigate("review");
  };
  document.querySelectorAll("[data-snack-adjust]").forEach(
    (button) =>
      (button.onclick = () => {
        const id = button.dataset.snackAdjust;
        const next = Math.max(
          0,
          Math.min(
            Math.min(
              20,
              extras.concessions.find((i) => i.id === id)?.available ?? 20,
            ),
            (orderExtras.snacks.get(id) || 0) + Number(button.dataset.delta),
          ),
        );
        if (next) orderExtras.snacks.set(id, next);
        else orderExtras.snacks.delete(id);
        document.querySelector(`[data-snack-count="${id}"]`).textContent = next;
        update();
      }),
  );
  update();
}

// Kiểm tra vé: chỉ hiển thị thông tin đơn sau khi chọn hoặc bỏ qua bắp nước.
async function reviewPage() {
  if (!seatData || !selected.size) return navigate("seats");
  if (!session) return navigate("login");
  const show = seatData.showtime;
  const movie = movies.find((item) => item.id === show.movieId);
  const seats = seatData.seats.filter((item) => selected.has(item.id));
  const extras = await api("/extras");
  layout(`
    
    <div class="booking-steps"><span>01 Chọn ghế</span><span>02 Bắp nước</span><strong>03 Kiểm tra vé</strong></div>
    <header class="review-heading"><div><div class="eyebrow">SẮP ĐẾN GIỜ TẬN HƯỞNG</div><h1>Kiểm tra vé của bạn</h1><p>Xem lại lựa chọn trước khi chuyển đến VNPay.</p></div>${icon("ticket")}</header>
    <div class="confirm-layout">
      <section class="confirm-ticket">
        <div class="confirm-movie"><img src="${esc(movie?.poster || "/assets/poster-fallback.svg")}" alt="Poster ${esc(movie?.title)}"><div><span class="eyebrow">THÔNG TIN BUỔI CHIẾU</span><h2>${esc(movie?.title || "Phim")}</h2><p>${esc(movie?.genre)} · ${esc(movie?.rating)} · ${movie?.duration || "—"} phút</p></div></div>
        <dl class="confirm-details">${[
          ["Suất chiếu", date(show.startAt)],
          ["Rạp", show.cinema || "CineVerse"],
          ["Phòng chiếu", show.room],
          ["Ghế", seats.map((s) => s.id).join(", ")],
          ["Người đặt", session.user.name],
          ["Điện thoại", session.user.phone || "Chưa cập nhật"],
          ["Email", session.user.email],
        ]
          .map(
            ([label, value]) =>
              `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`,
          )
          .join("")}</dl>
        <div class="confirm-food"><div class="section-inline"><h3>${icon("food")} Bắp nước đi cùng</h3><button class="ghost" id="edit-snacks">${icon("edit")} Chỉnh sửa</button></div><div id="food-list"></div></div>
      </section>
      <aside class="confirm-side"><div class="section-inline"><div><span class="eyebrow">TỔNG KẾT ĐƠN HÀNG</span><h2>Chi tiết thanh toán</h2></div>${icon("wallet")}</div><div id="quote-lines" aria-live="polite">${loadingState(2)}</div>
        <section class="voucher-area"><details class="voucher-picker"><summary>${icon("tag")} Chọn voucher có sẵn <span>${extras.vouchers.length} ưu đãi</span>${icon("chevron")}</summary><div class="voucher-grid">${extras.vouchers.map((item) => `<button type="button" class="voucher-card ${orderExtras.voucher === item.code ? "active" : ""}" data-voucher="${esc(item.code)}" aria-pressed="${orderExtras.voucher === item.code}"><span class="voucher-icon">${icon("tag")}</span><span><strong>${esc(item.code)}</strong><small>${esc(item.label)}</small></span></button>`).join("") || '<p class="muted">Chưa có voucher khả dụng. Bạn có thể nhập mã bên dưới.</p>'}</div></details><p id="voucher-message" class="voucher-message" role="status"></p></section>
        <div class="review-total"><span>Tổng thanh toán<small>Giá được xác nhận từ máy chủ</small></span><strong id="quote-total">—</strong></div><button class="primary full" id="pay" disabled>Thanh toán qua VNPay ${icon("arrow")}</button><p class="checkout-note">${icon("shield")} Thông tin vé được giữ nguyên trong quá trình thanh toán.</p>
      </aside>
    </div>`);
  const food = extras.concessions.filter((item) =>
    orderExtras.snacks.get(item.id),
  );
  $("#food-list").innerHTML = food.length
    ? `<div class="food-breakdown"><div class="food-breakdown-head"><span>Món đã chọn</span><span>SL</span><span>Đơn giá</span><span>Thành tiền</span></div>${food.map((item) => `<div><strong>${esc(item.name)}</strong><span>×${orderExtras.snacks.get(item.id)}</span><span>${money(item.price)}</span><b>${money(item.price * orderExtras.snacks.get(item.id))}</b></div>`).join("")}</div>`
    : '<p class="muted food-empty">Bạn chưa thêm bắp nước. Có thể tiếp tục thanh toán chỉ với vé.</p>';
  let quoteVersion = 0;
  const updateQuote = async () => {
    const version = ++quoteVersion;
    $("#pay").disabled = true;
    document.querySelectorAll("[data-voucher]").forEach((button) => {
      const active = button.dataset.voucher === orderExtras.voucher;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    try {
      const quote = await api("/bookings/quote", {
        method: "POST",
        body: JSON.stringify(orderPayload()),
      });
      if (version !== quoteVersion || page !== "review") return false;
      $("#quote-lines").innerHTML =
        `<div class="review-row"><span>Vé (${seats.length})</span><strong>${money(quote.seatTotal)}</strong></div><div class="review-row"><span>Bắp nước</span><strong>${money(quote.snackTotal)}</strong></div>${quote.discount ? `<div class="review-row"><span>Ưu đãi ${esc(quote.voucher)}</span><strong>−${money(quote.discount)}</strong></div>` : ""}`;
      $("#quote-total").textContent = money(quote.total);
      $("#voucher-message").textContent = quote.voucher
        ? `Đã áp dụng ${quote.voucher}`
        : "Chưa áp dụng voucher";
      $("#voucher-message").classList.remove("is-error");
      $("#pay").disabled = false;
      return true;
    } catch (error) {
      if (version !== quoteVersion || page !== "review") return false;
      $("#quote-total").textContent = "—";
      $("#voucher-message").textContent = error.message;
      $("#voucher-message").classList.add("is-error");
      return false;
    }
  };
  document
    .querySelector(".voucher-area")
    .insertAdjacentHTML(
      "beforeend",
      `<label class="field voucher-code-field">Mã ưu đãi<input id="voucher-code" value="${esc(orderExtras.voucher)}" maxlength="32" placeholder="Ví dụ: CINE10"></label><div class="voucher-entry"><button type="button" class="outline" id="apply-voucher">Áp dụng</button><button type="button" class="ghost" id="clear-voucher">Bỏ mã</button></div>`,
    );
  $("#apply-voucher").onclick = () => {
    orderExtras.voucher = $("#voucher-code").value.trim().toUpperCase();
    saveDraft();
    updateQuote();
  };
  $("#clear-voucher").onclick = () => {
    orderExtras.voucher = "";
    $("#voucher-code").value = "";
    saveDraft();
    updateQuote();
  };
  $("#edit-snacks").onclick = () => navigate("snacks");
  document.querySelectorAll("[data-voucher]").forEach(
    (button) =>
      (button.onclick = () => {
        orderExtras.voucher =
          orderExtras.voucher === button.dataset.voucher
            ? ""
            : button.dataset.voucher;
        saveDraft();
        $("#voucher-code").value = orderExtras.voucher;
        document
          .querySelectorAll("[data-voucher]")
          .forEach((item) =>
            item.classList.toggle(
              "active",
              item.dataset.voucher === orderExtras.voucher,
            ),
          );
        updateQuote();
      }),
  );
  $("#pay").onclick = async (event) => {
    const button = event.currentTarget;
    if (!(await updateQuote())) return;
    button.disabled = true;
    try {
      const result = await api("/bookings/checkout", {
        method: "POST",
        body: JSON.stringify(orderPayload()),
      });
      sessionStorage.removeItem("cinema-draft");
      location.href = result.paymentUrl;
    } catch (error) {
      toast(error);
      button.disabled = false;
    }
  };
  await updateQuote();
}
