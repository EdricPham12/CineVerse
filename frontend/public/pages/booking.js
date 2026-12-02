async function seatPage(preserveSelection = false) {
  const previous = preserveSelection ? [...selected] : [];
  seatData = await api(`/showtimes/${activeShow}/seats`);
  selected.clear();
  for (const id of previous)
    if (seatData.seats.some((seat) => seat.id === id && seat.status === "AVAILABLE"))
      selected.add(id);
  const s = seatData.showtime,
    m = movies.find((x) => x.id === s.movieId);
  layout(
    `<a class="back" href="#" id="back">← Suất chiếu</a><h1 class="page-title">Chọn ghế</h1><div class="two"><section class="panel"><h2>${esc(m.title)}</h2><p class="muted">${date(s.startAt)} · ${esc(s.room)}</p><div class="screen"></div><div class="seats">${seatData.seats.map((x) => `<button class="seat ${x.type === "VIP" ? "vip" : ""} ${x.status !== "AVAILABLE" ? "unavailable" : ""} ${selected.has(x.id) ? "selected" : ""}" data-seat="${x.id}" ${x.status !== "AVAILABLE" ? "disabled" : ""} aria-label="Ghế ${x.id}, ${x.status}">${x.id}</button>`).join("")}</div><div class="legend"><span><i class="legend-key available"></i>Còn trống</span><span><i class="legend-key selected-key"></i>Đang chọn</span><span><i class="legend-key vip-key"></i>VIP (hàng E)</span><span><i class="legend-key sold-key"></i>Đã bán / đang thanh toán</span></div></section><aside class="panel"><h3>Thông tin đặt vé</h3><div class="summary-row"><span>Ghế</span><b id="chosen">${[...selected].sort().join(", ") || "Chưa chọn"}</b></div><div class="summary-row"><span>Tổng cộng</span><b class="total" id="total">${money(seatData.seats.filter((seat) => selected.has(seat.id)).reduce((sum, seat) => sum + seat.price, 0))}</b></div><p class="muted">Giá ghế VIP cao hơn 40%. Bạn sẽ được kiểm tra thông tin trước khi thanh toán.</p><button class="primary full" id="checkout">Xem lại đơn đặt</button></aside></div>`,
  );
  $("#back").onclick = (e) => {
    e.preventDefault();
    navigate("movie");
  };
  document.querySelectorAll("[data-seat]").forEach(
    (x) =>
      (x.onclick = () => {
        selected.has(x.dataset.seat)
          ? selected.delete(x.dataset.seat)
          : selected.size < 6
            ? selected.add(x.dataset.seat)
            : toast("Tối đa 6 ghế mỗi đơn");
        x.classList.toggle("selected", selected.has(x.dataset.seat));
        $("#chosen").textContent =
          [...selected].sort().join(", ") || "Chưa chọn";
        $("#total").textContent = money(
          seatData.seats
            .filter((y) => selected.has(y.id))
            .reduce((n, y) => n + y.price, 0),
        );
      }),
  );
  $("#checkout").onclick = async () => {
    if (!selected.size) return toast("Vui lòng chọn ghế");
    if (!session) {
      toast("Đăng nhập để đặt vé");
      return navigate("login");
    }
    if (!session.user.verified) {
      toast("Xác minh email trước khi đặt vé");
      return navigate("verify");
    }
    navigate("review");
  };
}

// Xem lại đơn: chọn bắp nước, áp voucher và xem giá do backend tính.
async function reviewPage() {
  if (!seatData || !selected.size) return navigate("seats");
  if (!session) return navigate("login");
  const s = seatData.showtime;
  const m = movies.find((movie) => movie.id === s.movieId);
  const extras = await api("/extras");
  const seats = seatData.seats.filter((seat) => selected.has(seat.id));
  layout(`
    <a class="back" href="#" id="back">← Đổi ghế</a>
    <div class="review-heading"><div class="eyebrow">Bước cuối trước thanh toán</div><h1>Kiểm tra đơn đặt vé</h1><p>Chọn bắp nước, thêm voucher rồi xem lại tổng tiền.</p></div>
    <div class="two">
      <section class="panel review-panel">
        <h2>${esc(m?.title || "Phim")}</h2>
        <div class="review-row"><span>Suất chiếu</span><strong>${date(s.startAt)}</strong></div>
        <div class="review-row"><span>Phòng / ghế</span><strong>${esc(s.room)} · ${seats.map((item) => esc(item.id)).join(", ")}</strong></div>
        <div class="review-row"><span>Người đặt</span><strong>${esc(session.user.name)}</strong></div>
        <div class="review-row"><span>Email</span><strong>${esc(session.user.email)}</strong></div>
        <div class="review-row"><span>Số điện thoại</span><strong>${esc(session.user.phone || "Chưa cập nhật")}</strong></div>
        <div class="review-extras">
          <div class="extras-title"><div><h3>Menu bắp nước</h3><p>Chọn món và nhận tại quầy cùng với vé.</p></div><span>TÙY CHỌN</span></div>
          <div class="snack-grid">${extras.concessions.map((item, index) => `<article class="snack-card"><div class="snack-image" style="background-position:${(index % 3) * 50}% ${Math.floor(index / 3) * 50}%"></div><div class="snack-body"><small>${esc(item.category)}</small><strong>${esc(item.name)}</strong><p>${esc(item.description)}</p><div class="snack-bottom"><b>${money(item.price)}</b><div class="snack-quantity"><button type="button" data-snack-adjust="${esc(item.id)}" data-delta="-1" aria-label="Giảm ${esc(item.name)}">−</button><span data-snack-count="${esc(item.id)}">0</span><button type="button" data-snack-adjust="${esc(item.id)}" data-delta="1" aria-label="Thêm ${esc(item.name)}">+</button></div></div></div></article>`).join("")}</div>
          <div class="extras-title voucher-title"><div><h3>Ưu đãi của bạn</h3><p>Chọn một voucher phù hợp với đơn hàng.</p></div></div>
          <div class="voucher-grid">${extras.vouchers.map((item) => `<button type="button" class="voucher-card" data-voucher="${esc(item.code)}"><span class="voucher-icon">%</span><span><strong>${esc(item.code)}</strong><small>${esc(item.label)}</small></span><b>Chọn</b></button>`).join("")}</div>
          <p id="voucher-message" class="voucher-message"></p>
        </div>
      </section>
      <aside class="panel review-panel review-summary"><h2>Thanh toán</h2><div id="quote-lines"></div><div class="review-total"><span>Tổng cộng</span><strong id="quote-total">—</strong></div><p class="muted">Tổng tiền được kiểm tra lại khi chuyển sang VNPay.</p><button class="primary full" id="pay" disabled>Thanh toán qua VNPay</button></aside>
    </div>`);
  const snackCounts = new Map();
  let selectedVoucher = "";
  const payload = () => ({
    showtimeId: s.id,
    seatIds: seats.map((item) => item.id),
    snacks: [...snackCounts].filter(([, quantity]) => quantity > 0).map(([id, quantity]) => ({ id, quantity })),
    voucher: selectedVoucher,
  });
  const updateQuote = async () => {
    $("#pay").disabled = true;
    try {
      const quote = await api("/bookings/quote", { method: "POST", body: JSON.stringify(payload()) });
      $("#quote-lines").innerHTML = `<div class="review-row"><span>Vé (${seats.length})</span><strong>${money(quote.seatTotal)}</strong></div>${quote.snackTotal ? `<div class="review-row"><span>Bắp nước</span><strong>${money(quote.snackTotal)}</strong></div>` : ""}${quote.discount ? `<div class="review-row"><span>Voucher ${esc(quote.voucher)}</span><strong>−${money(quote.discount)}</strong></div>` : ""}`;
      $("#quote-total").textContent = money(quote.total);
      $("#voucher-message").textContent = quote.voucher ? `Đã áp dụng ${quote.voucher}` : "";
      $("#pay").disabled = false;
      return true;
    } catch (err) {
      $("#voucher-message").textContent = err.message;
      return false;
    }
  };
  $("#back").onclick = (e) => { e.preventDefault(); navigate("seats", { preserveSelection: true }); };
  document.querySelectorAll("[data-snack-adjust]").forEach((button) => button.onclick = () => {
    const id = button.dataset.snackAdjust;
    const count = Math.max(0, Math.min(5, (snackCounts.get(id) || 0) + Number(button.dataset.delta)));
    snackCounts.set(id, count);
    document.querySelector(`[data-snack-count="${id}"]`).textContent = count;
    updateQuote();
  });
  document.querySelectorAll("[data-voucher]").forEach((button) => button.onclick = () => {
    selectedVoucher = selectedVoucher === button.dataset.voucher ? "" : button.dataset.voucher;
    document.querySelectorAll("[data-voucher]").forEach((item) => item.classList.toggle("active", item.dataset.voucher === selectedVoucher));
    updateQuote();
  });
  $("#pay").onclick = async (e) => {
    const button = e.currentTarget;
    if (!await updateQuote()) return;
    button.disabled = true;
    try {
      const result = await api("/bookings/checkout", { method: "POST", body: JSON.stringify(payload()) });
      location.href = result.paymentUrl;
    } catch (err) { toast(err); button.disabled = false; }
  };
  await updateQuote();
}
