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
    `<a class="back" href="#" id="back">← Suất chiếu</a><h1 class="page-title">Chọn ghế</h1><div class="two"><section class="panel"><h2>${esc(m.title)}</h2><p class="muted">${date(s.startAt)} · ${esc(s.room)}</p><div class="screen"></div><div class="seats">${seatData.seats.map((x) => `<button class="seat ${x.type === "VIP" ? "vip" : ""} ${x.status !== "AVAILABLE" ? "unavailable" : ""} ${selected.has(x.id) ? "selected" : ""}" data-seat="${x.id}" ${x.status !== "AVAILABLE" ? "disabled" : ""} aria-label="Ghế ${x.id}, ${x.status}">${x.id}</button>`).join("")}</div><div class="legend"><span><i class="legend-key available"></i>Còn trống</span><span><i class="legend-key selected-key"></i>Đang chọn</span><span><i class="legend-key vip-key"></i>VIP (hàng E)</span><span><i class="legend-key sold-key"></i>Đã bán / đang thanh toán</span></div></section><aside class="panel"><h3>Thông tin đặt vé</h3><div class="summary-row"><span>Ghế</span><b id="chosen">${[...selected].sort().join(", ") || "Chưa chọn"}</b></div><div class="summary-row"><span>Tổng cộng</span><b class="total" id="total">${money(seatData.seats.filter((seat) => selected.has(seat.id)).reduce((sum, seat) => sum + seat.price, 0))}</b></div><p class="muted">Giá ghế VIP cao hơn 40%. Bạn sẽ được kiểm tra thông tin trước khi thanh toán.</p><button class="primary full" id="checkout">Chọn bắp nước</button></aside></div>`,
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
    orderExtras = { snacks: new Map(), voucher: "" };
    navigate("snacks");
  };
}

 // Chọn bắp nước: khách có thể thêm món hoặc bỏ qua trước khi xem vé.
 let orderExtras = { snacks: new Map(), voucher: "" };
 function orderPayload() {
   return {
     showtimeId: seatData.showtime.id,
     seatIds: [...selected].sort(),
     snacks: [...orderExtras.snacks].filter(([, quantity]) => quantity > 0)
       .map(([id, quantity]) => ({ id, quantity })),
     voucher: orderExtras.voucher,
   };
 }

 async function snackPage() {
   if (!seatData || !selected.size) return navigate("seats");
   if (!session) return navigate("login");
   const extras = await api("/extras");
   const show = seatData.showtime;
   const movie = movies.find((item) => item.id === show.movieId);
   const seats = seatData.seats.filter((item) => selected.has(item.id));
   const seatTotal = seats.reduce((sum, item) => sum + item.price, 0);
   layout(`
     <a class="back" href="#" id="back">← Đổi ghế</a>
     <div class="booking-steps"><span>01 Chọn ghế</span><strong>02 Bắp nước</strong><span>03 Kiểm tra vé</span></div>
     <header class="snack-page-head"><div><div class="eyebrow">THÊM MÓN TÙY THÍCH</div><h1>Bắp nước cho buổi chiếu?</h1><p>Chọn món bạn thích, hoặc bỏ qua để tiếp tục với vé xem phim.</p></div><div class="snack-show"><b>${esc(movie?.title || "Phim")}</b><span>${date(show.startAt)} · ${esc(show.room)} · Ghế ${seats.map((item) => esc(item.id)).join(", ")}</span></div></header>
     <div class="snack-layout">
       <section class="snack-menu"><div class="snack-grid">${extras.concessions.map((item, index) => `<article class="snack-card"><div class="snack-image" style="background-position:${(index % 3) * 50}% ${Math.floor(index / 3) * 50}%"></div><div class="snack-body"><small>${esc(item.category)}</small><strong>${esc(item.name)}</strong><p>${esc(item.description)}</p><div class="snack-bottom"><b>${money(item.price)}</b><div class="snack-quantity"><button type="button" data-snack-adjust="${esc(item.id)}" data-delta="-1" aria-label="Giảm ${esc(item.name)}">−</button><span data-snack-count="${esc(item.id)}">${orderExtras.snacks.get(item.id) || 0}</span><button type="button" data-snack-adjust="${esc(item.id)}" data-delta="1" aria-label="Thêm ${esc(item.name)}">+</button></div></div></div></article>`).join("")}</div></section>
       <aside class="snack-sidebar"><span class="side-kicker">ĐƠN CỦA BẠN</span><h2>${esc(movie?.title || "Phim")}</h2><p>${date(show.startAt)} · Ghế ${seats.map((item) => esc(item.id)).join(", ")}</p><div class="review-row"><span>Vé (${seats.length})</span><strong>${money(seatTotal)}</strong></div><div class="review-row"><span>Món đã chọn</span><strong id="snack-picked">—</strong></div><div class="review-total"><span>Tạm tính</span><strong id="snack-total">${money(seatTotal)}</strong></div><button class="primary full" id="continue-snacks">Tiếp tục xem vé →</button><button class="skip-snacks" id="skip-snacks">Không thêm món</button></aside>
     </div>`);
   const update = () => {
     const picked = extras.concessions.filter((item) => orderExtras.snacks.get(item.id));
     const snackTotal = picked.reduce((sum, item) => sum + item.price * orderExtras.snacks.get(item.id), 0);
     $("#snack-picked").textContent = picked.length ? picked.map((item) => `${item.name} ×${orderExtras.snacks.get(item.id)}`).join(", ") : "Chưa chọn";
     $("#snack-total").textContent = money(seatTotal + snackTotal);
   };
   $("#back").onclick = (event) => { event.preventDefault(); navigate("seats", { preserveSelection: true }); };
   $("#continue-snacks").onclick = () => navigate("review");
   $("#skip-snacks").onclick = () => {
     orderExtras.snacks.clear();
     orderExtras.voucher = "";
     navigate("review");
   };
   document.querySelectorAll("[data-snack-adjust]").forEach((button) => button.onclick = () => {
     const id = button.dataset.snackAdjust;
     const next = Math.max(0, Math.min(5, (orderExtras.snacks.get(id) || 0) + Number(button.dataset.delta)));
     if (next) orderExtras.snacks.set(id, next);
     else orderExtras.snacks.delete(id);
     document.querySelector(`[data-snack-count="${id}"]`).textContent = next;
     update();
   });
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
     <a class="back" href="#" id="back">← Quay lại bắp nước</a>
     <div class="booking-steps"><span>01 Chọn ghế</span><span>02 Bắp nước</span><strong>03 Kiểm tra vé</strong></div>
     <header class="review-heading"><div class="eyebrow">XÁC NHẬN ĐƠN ĐẶT VÉ</div><h1>Kiểm tra vé trước khi thanh toán</h1><p>Thông tin đơn hàng và ưu đãi của bạn.</p></header>
     <div class="confirm-layout">
       <section class="confirm-ticket">
         <div class="confirm-movie"><img src="${esc(movie?.poster || "")}" alt="Poster ${esc(movie?.title || "Phim")}"><div><span>CINEVERSE / ĐƠN ĐẶT VÉ</span><h2>${esc(movie?.title || "Phim")}</h2><p>${esc(movie?.genre || "")} · ${esc(movie?.rating || "")}</p></div></div>
         <div class="confirm-details"><div><small>SUẤT CHIẾU</small><strong>${date(show.startAt)}</strong></div><div><small>PHÒNG CHIẾU</small><strong>${esc(show.room)}</strong></div><div><small>GHẾ</small><strong>${seats.map((item) => esc(item.id)).join(", ")}</strong></div><div><small>NGƯỜI ĐẶT</small><strong>${esc(session.user.name)}</strong></div><div><small>EMAIL</small><strong>${esc(session.user.email)}</strong></div><div><small>SỐ ĐIỆN THOẠI</small><strong>${esc(session.user.phone || "Chưa cập nhật")}</strong></div></div>
         <div class="confirm-food"><div><h3>Bắp nước</h3><button id="edit-snacks">Chỉnh sửa</button></div><p id="food-list"></p></div>
       </section>
       <aside class="confirm-side"><span class="side-kicker">THANH TOÁN</span><h2>Chi tiết đơn</h2><div id="quote-lines"></div><div class="review-total"><span>Tổng cộng</span><strong id="quote-total">—</strong></div><div class="voucher-area"><h3>Chọn voucher</h3><div class="voucher-grid">${extras.vouchers.map((item) => `<button type="button" class="voucher-card ${orderExtras.voucher === item.code ? "active" : ""}" data-voucher="${esc(item.code)}"><span class="voucher-icon">%</span><span><strong>${esc(item.code)}</strong><small>${esc(item.label)}</small></span></button>`).join("")}</div><p id="voucher-message" class="voucher-message"></p></div><button class="primary full" id="pay" disabled>Thanh toán qua VNPay →</button></aside>
     </div>`);
   const food = extras.concessions.filter((item) => orderExtras.snacks.get(item.id));
   $("#food-list").textContent = food.length ? food.map((item) => `${item.name} × ${orderExtras.snacks.get(item.id)}`).join(" · ") : "Không thêm bắp nước";
   const updateQuote = async () => {
     $("#pay").disabled = true;
     try {
       const quote = await api("/bookings/quote", { method: "POST", body: JSON.stringify(orderPayload()) });
       $("#quote-lines").innerHTML = `<div class="review-row"><span>Vé (${seats.length})</span><strong>${money(quote.seatTotal)}</strong></div><div class="review-row"><span>Bắp nước</span><strong>${money(quote.snackTotal)}</strong></div>${quote.discount ? `<div class="review-row"><span>Ưu đãi ${esc(quote.voucher)}</span><strong>−${money(quote.discount)}</strong></div>` : ""}`;
       $("#quote-total").textContent = money(quote.total);
       $("#voucher-message").textContent = quote.voucher ? `Đã áp dụng ${quote.voucher}` : "";
       $("#pay").disabled = false;
       return true;
     } catch (error) {
       $("#voucher-message").textContent = error.message;
       return false;
     }
   };
   $("#back").onclick = (event) => { event.preventDefault(); navigate("snacks"); };
   $("#edit-snacks").onclick = () => navigate("snacks");
   document.querySelectorAll("[data-voucher]").forEach((button) => button.onclick = () => {
     orderExtras.voucher = orderExtras.voucher === button.dataset.voucher ? "" : button.dataset.voucher;
     document.querySelectorAll("[data-voucher]").forEach((item) => item.classList.toggle("active", item.dataset.voucher === orderExtras.voucher));
     updateQuote();
   });
   $("#pay").onclick = async (event) => {
     const button = event.currentTarget;
     if (!await updateQuote()) return;
     button.disabled = true;
     try {
       const result = await api("/bookings/checkout", { method: "POST", body: JSON.stringify(orderPayload()) });
       location.href = result.paymentUrl;
     } catch (error) { toast(error); button.disabled = false; }
   };
   await updateQuote();
 }
