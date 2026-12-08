async function seatPage(preserveSelection = false) {
  if (!activeShow) {
    if (!(await restoreBooking())) return navigate("home");
    preserveSelection = true;
  }
  const previous = preserveSelection ? [...selected] : [];
  seatData = await api(`/showtimes/${encodeURIComponent(activeShow)}/seats`);
  if (!movies.length) movies = await api("/movies");
  selected = new Set(
    previous.filter((id) =>
      seatData.seats.some(
        (s) => s.id === id && ["AVAILABLE", "HELD_BY_YOU"].includes(s.status),
      ),
    ),
  );
  if (seatData.hold && !selected.size)
    selected = new Set(seatData.hold.seatIds);
  const show = seatData.showtime,
    movie = movies.find((m) => m.id === show.movieId);
  const columns = Math.max(...seatData.seats.map((s) => s.column)) + 1;
  const renderSeat = (seat) => {
    const available = ["AVAILABLE", "HELD_BY_YOU"].includes(seat.status);
    return `<button class="seat ${seat.type === "VIP" ? "vip" : seat.type === "COUPLE" ? "couple" : ""} ${seat.status === "MAINTENANCE" ? "maintenance" : ""} ${seat.type === "AISLE" ? "aisle" : ""} ${available ? "" : "unavailable"} ${selected.has(seat.id) ? "selected" : ""}" style="grid-row:${seat.row + 1};grid-column:${seat.column + 1}" data-seat="${esc(seat.id)}" ${available ? "" : "disabled"} aria-pressed="${selected.has(seat.id)}" aria-label="Ghế ${esc(seat.id)}, ${esc(seat.type)}, ${esc(seat.status)}, ${money(seat.price)}">${seat.type === "AISLE" ? "" : esc(seat.id)}</button>`;
  };
  layout(
    `<div class="booking-steps"><strong>01 Chọn ghế</strong><span>02 Bắp nước</span><span>03 Kiểm tra vé</span></div><h1 class="page-title">Chọn chỗ cho trải nghiệm của bạn</h1><div class="two"><section class="panel"><h2>${esc(movie?.title)}</h2><p class="muted">${date(show.startAt)} · ${esc(show.room)}</p><div class="screen" aria-label="Màn hình"></div><div class="seat-scroll"><div class="seats" style="grid-template-columns:repeat(${columns},minmax(30px,1fr))">${seatData.seats.map(renderSeat).join("")}</div></div><div class="legend"><span><i class="legend-key available"></i>Thường</span><span><i class="legend-key vip-key"></i>VIP</span><span><i class="legend-key couple-key"></i>Ghế đôi (2 chỗ)</span><span><i class="legend-key selected-key"></i>Đang chọn</span><span><i class="legend-key sold-key"></i>Đã bán / giữ</span><span><i class="legend-key maintenance-key"></i>Bảo trì</span></div><p class="muted">Trạng thái cập nhật mỗi 5 giây. Chọn ghế rồi tiếp tục để giữ ghế ${seatData.holdMinutes || 15} phút (tối đa đến giờ chiếu).</p></section><aside class="panel"><h3>Thông tin đặt vé</h3><div class="summary-row"><span>Ghế</span><b id="chosen"></b></div><div class="summary-row"><span>Tạm tính</span><b class="total" id="total"></b></div><p class="muted">Giá được xác nhận từ máy chủ. Tối đa 6 ghế mỗi đơn.</p><button class="primary full" id="checkout">Giữ ghế & chọn bắp nước</button><p id="seat-message" role="status"></p></aside></div>`,
  );
  const update = () => {
    $("#chosen").textContent = [...selected].sort().join(", ") || "Chưa chọn";
    $("#total").textContent = money(
      seatData.seats
        .filter((s) => selected.has(s.id))
        .reduce((sum, s) => sum + s.price, 0),
    );
    saveDraft();
  };
  document.querySelectorAll("[data-seat]").forEach(
    (button) =>
      (button.onclick = () => {
        const id = button.dataset.seat;
        if (selected.has(id)) selected.delete(id);
        else if (selected.size < 6) selected.add(id);
        else return toast("Tối đa 6 ghế mỗi đơn");
        button.classList.toggle("selected", selected.has(id));
        button.setAttribute("aria-pressed", String(selected.has(id)));
        update();
      }),
  );
  let refreshing = false;
  window.seatPoll = setInterval(async () => {
    if (refreshing || page !== "seats") return;
    refreshing = true;
    try {
      const data = await api(
        `/showtimes/${encodeURIComponent(activeShow)}/seats`,
      );
      if (page !== "seats") return;
      seatData = data;
      let lost = false;
      for (const seat of data.seats) {
        const button = [...document.querySelectorAll("[data-seat]")].find(
          (b) => b.dataset.seat === seat.id,
        );
        if (!button) continue;
        const available = ["AVAILABLE", "HELD_BY_YOU"].includes(seat.status);
        button.disabled = !available;
        button.classList.toggle("unavailable", !available);
        if (!available && selected.delete(seat.id)) {
          button.classList.remove("selected");
          lost = true;
        }
      }
      if (lost) toast("Một số ghế vừa thay đổi trạng thái. Vui lòng chọn lại.");
      update();
    } catch (e) {
      if ($("#seat-message"))
        $("#seat-message").textContent =
          "Chưa cập nhật được ghế. Máy chủ sẽ kiểm tra lại khi tiếp tục.";
    } finally {
      refreshing = false;
    }
  }, 5000);
  $("#checkout").onclick = async (e) => {
    if (!selected.size) return toast("Vui lòng chọn ghế");
    saveDraft();
    if (!session) return navigate("login");
    if (!session.user.verified) return navigate("verify");
    const button = e.currentTarget;
    button.disabled = true;
    try {
      seatData.hold = await api("/bookings/holds", {
        method: "POST",
        body: JSON.stringify({
          showtimeId: activeShow,
          seatIds: [...selected],
        }),
      });
      saveDraft();
      navigate("snacks");
    } catch (e) {
      toast(e);
      button.disabled = false;
    }
  };
  update();
}
function bookingClock() {
  if (!["seats", "snacks", "review"].includes(page) || !seatData?.hold) return;
  const held = seatData.hold;
  const clockOffset =
    (held.serverTime || seatData.serverTime || Date.now()) - Date.now();
  document
    .querySelector("main")
    .insertAdjacentHTML(
      "afterbegin",
      '<div class="hold-banner"><span id="hold-countdown" role="timer"></span><button class="ghost" id="release-hold">Hủy giữ ghế</button></div>',
    );
  const tick = () => {
    const remaining = Math.max(
      0,
      Math.ceil((new Date(held.expiresAt) - Date.now() - clockOffset) / 1000),
    );
    if (!$("#hold-countdown")) return false;
    $("#hold-countdown").textContent =
      `Ghế của bạn được giữ: ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
    if (!remaining) {
      clearInterval(window.holdClock);
      seatData.hold = null;
      selected.clear();
      saveDraft();
      toast("Đã hết thời gian giữ ghế. Vui lòng chọn lại.");
      navigate("seats");
      return false;
    }
  };
  clearInterval(window.holdClock);
  if (tick() !== false) window.holdClock = setInterval(tick, 1000);
  $("#release-hold")?.addEventListener("click", async () => {
    try {
      await api(`/bookings/${encodeURIComponent(held.id)}/cancel`, {
        method: "POST",
        body: "{}",
      });
      seatData.hold = null;
      selected.clear();
      saveDraft();
      navigate("seats");
    } catch (e) {
      toast(e);
    }
  });
}
