// Hướng dẫn vào rạp, nhận vé và nội quy phòng chiếu.
function cinemaPage() {
  const seats = Array.from(
    { length: 5 },
    (_, row) =>
      `<div class="cinema-seat-row">${Array.from(
        { length: 8 },
        (_, column) =>
          `<i class="${row === 4 ? "vip" : ""}" title="Ghế ${"ABCDE"[row]}${column + 1}"></i>`,
      ).join("")}</div>`,
  ).join("");
  layout(`<div class="cinema-page">
    <section class="cinema-hero">
      <div class="cinema-hero-copy"><div class="eyebrow">CINEVERSE / HƯỚNG DẪN ĐI XEM PHIM</div><h1>Một buổi xem phim<br><em>thật trọn vẹn.</em></h1><p>Chuẩn bị mã vé, chọn món bạn thích và đến quầy trước giờ chiếu. Mọi thông tin cần thiết đều nằm trong vé của bạn.</p><div class="cinema-hero-facts"><span><b>40</b> ghế mỗi phòng</span><span><b>15'</b> có mặt trước giờ chiếu</span><span><b>E</b> hàng ghế VIP</span></div></div>
      <div class="cinema-hero-visual" aria-label="Sơ đồ ghế trong phòng chiếu"><div class="cinema-screen">MÀN HÌNH</div><div class="cinema-seatmap">${seats}</div><div class="cinema-map-key"><span><i></i>Ghế thường</span><span><i class="vip"></i>Ghế VIP</span></div></div>
    </section>
    <section class="cinema-journey"><div class="cinema-section-heading"><span>TRƯỚC KHI PHIM BẮT ĐẦU</span><h2>Ba bước vào rạp</h2></div><div class="cinema-journey-grid">
      <article><b>01</b><h3>Mở vé của tôi</h3><p>Trong tài khoản, chọn đơn đã thanh toán để xem phim, suất chiếu, phòng và ghế.</p></article>
      <article><b>02</b><h3>Xuất trình mã vé</h3><p>Đưa mã vạch của từng ghế cho nhân viên tại quầy. Mã đã sử dụng không quét lại được.</p></article>
      <article><b>03</b><h3>Nhận món và vào phòng</h3><p>Nếu đã mua bắp nước, nhận món tại quầy rồi đến đúng phòng và ghế in trên vé.</p></article>
    </div></section>
    <section class="cinema-rules"><div class="cinema-section-heading"><span>GIỮ TRẢI NGHIỆM CHUNG</span><h2>Nội quy phòng chiếu</h2><p>Đọc nhanh trước khi vào rạp để buổi xem của mọi người thoải mái hơn.</p></div><div class="cinema-rules-grid">
      <article><span>01 / ĐỒ ĂN</span><h3>Không mang đồ ăn bên ngoài</h3><p>Thức ăn và đồ uống mua ngoài rạp không được mang vào phòng chiếu.</p></article>
      <article><span>02 / ĐỘ TUỔI</span><h3>Kiểm tra phân loại phim</h3><p>Chọn phim đúng độ tuổi ghi trên trang phim và xuất trình giấy tờ khi được yêu cầu.</p></article>
      <article><span>03 / ĐIỆN THOẠI</span><h3>Giữ yên lặng</h3><p>Chuyển điện thoại sang chế độ im lặng và hạn chế ánh sáng màn hình khi phim đang chiếu.</p></article>
      <article><span>04 / BẢN QUYỀN</span><h3>Không ghi hình</h3><p>Không quay phim, ghi âm hoặc chụp ảnh màn hình trong phòng chiếu.</p></article>
      <article><span>05 / KHÔNG GIAN</span><h3>Không hút thuốc</h3><p>Giữ vệ sinh khu vực rạp, không hút thuốc và bỏ rác đúng nơi quy định.</p></article>
      <article><span>06 / THỜI GIAN</span><h3>Đến sớm 15 phút</h3><p>Có mặt trước giờ chiếu để kiểm tra mã vé, nhận món và tìm ghế dễ dàng.</p></article>
    </div></section>
  </div>`);
}
