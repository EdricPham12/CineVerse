async function home() {
  movies = await api("/movies");
  const featured = movies.filter((m) => m.poster);
  const lead = featured[0] || movies[0];
  layout(
    `<div class="home-page"><section class="home-hero"><div class="home-hero-copy"><div class="home-kicker"><span class="home-dot"></span> CineVerse / Lịch chiếu</div><h1>Hẹn nhau<br><em>ở rạp phim.</em></h1><p>Phim hay, ghế đẹp và bắp nước đã sẵn sàng cho buổi hẹn của bạn.</p><button class="home-hero-action" id="explore">Xem phim đang chiếu <span aria-hidden="true">↗</span></button><div class="home-hero-foot">PHIM NỔI BẬT <span>01 / ${String(featured.length).padStart(2, "0")}</span></div></div><div class="home-feature" style="background-color:${esc(lead?.color || "#272b35")}">${lead?.poster ? `<img src="${esc(lead.poster)}" alt="Poster ${esc(lead.title)}" onerror="this.style.display='none'">` : ""}<div class="home-feature-caption"><span>TRÊN MÀN ẢNH</span><strong>${esc(lead?.title || "CineVerse")}</strong></div></div></section><section class="movie-section" id="films"><div class="movie-section-head"><div><div class="home-kicker"><span class="home-dot"></span> Chọn bộ phim của bạn</div><h2>Danh sách phim<span class="movie-count">${String(movies.length).padStart(2, "0")}</span></h2></div><p>Chọn phim theo lịch chiếu và thể loại yêu thích</p></div><div class="movie-grid">${movies.map((m, i) => `<article class="movie-card"><div class="movie-poster" style="background-color:${esc(m.color || "#242832")}">${m.poster ? `<img src="${esc(m.poster)}" alt="Poster ${esc(m.title)}" loading="lazy" onerror="this.style.display='none'">` : ""}<span class="movie-number">${String(i + 1).padStart(2, "0")}</span><span class="movie-rating">${esc(m.rating)}</span></div><div class="movie-info"><div class="movie-genre">${esc(m.genre)} <span>·</span> ${m.duration} phút</div><h3 title="${esc(m.title)}">${esc(m.title)}</h3><p>${esc(m.description)}</p><button class="movie-action" data-movie="${m.id}">${m.comingSoon ? "Xem thông tin" : "Xem lịch chiếu"} <span aria-hidden="true">↗</span></button></div></article>`).join("")}</div></section></div>`,
  );
  // Tìm phim và lọc danh sách phim hot do CineVerse chọn.
  const hotMovies = featured.filter((movie) => !movie.comingSoon).slice(0, 8);
  const hotIds = new Set(hotMovies.map((movie) => movie.id));
  document.querySelector(".home-hero").insertAdjacentHTML("afterend",
    `<section class="hot-section"><div class="hot-head"><div><span>ĐƯỢC QUAN TÂM</span><h2>Phim nổi bật</h2></div><div class="hot-arrows"><button id="hot-prev" aria-label="Cuộn phim sang trái">←</button><button id="hot-next" aria-label="Cuộn phim sang phải">→</button></div></div><div class="hot-track">${hotMovies.map((movie) => `<button class="hot-card" data-hot-movie="${esc(movie.id)}"><img src="${esc(movie.poster)}" alt="Poster ${esc(movie.title)}" loading="lazy"><span class="hot-card-info"><b>${esc(movie.title)}</b><small>${esc(movie.genre)} · ${esc(movie.rating)}</small></span></button>`).join("")}</div></section>`);
  document.querySelectorAll("[data-hot-movie]").forEach((button) => button.onclick = () => { activeMovie = button.dataset.hotMovie; navigate("movie"); });
  const hotTrack = document.querySelector(".hot-track");
  $("#hot-prev").onclick = () => hotTrack.scrollBy({ left: -520, behavior: "smooth" });
  $("#hot-next").onclick = () => hotTrack.scrollBy({ left: 520, behavior: "smooth" });
  const cards = [...document.querySelectorAll(".movie-card")];
  document.querySelector(".movie-section-head").insertAdjacentHTML("afterend",
    `<div class="movie-tools"><div class="movie-filters"><button class="active" data-filter="now">Đang chiếu</button><button data-filter="soon">Sắp chiếu</button><button data-filter="hot">Phim hot</button><button data-filter="all">Tất cả</button></div><div class="movie-inputs"><select id="genre-filter" aria-label="Lọc theo thể loại"><option value="">Mọi thể loại</option>${["Hành động", "Hài", "Kinh dị", "Tình cảm", "Tâm lý", "Hoạt hình", "Gia đình", "Khoa học viễn tưởng"].map((genre) => `<option>${genre}</option>`).join("")}</select><input id="movie-search" type="search" placeholder="Tìm tên phim..." aria-label="Tìm kiếm phim"></div></div><p id="movie-empty" class="movie-empty" hidden>Không tìm thấy phim phù hợp.</p>`);
  cards.forEach((card, index) => {
    if (movies[index].comingSoon)
      card.querySelector(".movie-poster").insertAdjacentHTML("beforeend", '<span class="soon-tag">SẮP CHIẾU</span>');
    if (hotIds.has(movies[index].id))
      card.querySelector(".movie-poster").insertAdjacentHTML("beforeend", '<span class="hot-tag">HOT</span>');
  });
  let selectedFilter = "now";
  const normalize = (value) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  const filterMovies = () => {
    const query = normalize($("#movie-search").value.trim());
    let count = 0;
    cards.forEach((card, index) => {
      const movie = movies[index];
      const genre = normalize($("#genre-filter").value);
      const visible = (selectedFilter === "all" || (selectedFilter === "hot" && hotIds.has(movie.id)) || (selectedFilter === "now" && !movie.comingSoon) || (selectedFilter === "soon" && movie.comingSoon)) && normalize(`${movie.title} ${movie.genre}`).includes(query) && normalize(movie.genre).includes(genre);
      card.hidden = !visible;
      if (visible) count++;
    });
    $("#movie-empty").hidden = count > 0;
  };
  $("#movie-search").oninput = filterMovies;
  $("#genre-filter").onchange = filterMovies;
  document.querySelectorAll("[data-filter]").forEach((button) => button.onclick = () => {
    selectedFilter = button.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((item) => item.classList.toggle("active", item === button));
    filterMovies();
  });
  filterMovies();
  // Phim nổi bật: tự chuyển phim và cho phép lướt bằng nút mũi tên.
  const slides = featured.length ? featured : movies;
  const hero = document.querySelector(".home-feature");
  const controls = document.querySelector(".home-hero-foot");
  if (slides.length) {
    controls.innerHTML = `<span>PHIM NỔI BẬT</span><div class="feature-controls"><button id="feature-prev" aria-label="Phim trước">←</button><span id="feature-count"></span><button id="feature-next" aria-label="Phim tiếp theo">→</button></div>`;
    let current = 0;
    const showFeatured = (index) => {
      current = (index + slides.length) % slides.length;
      const movie = slides[current];
      hero.style.backgroundColor = movie.color || "#272b35";
      hero.innerHTML = `${movie.poster ? `<img src="${esc(movie.poster)}" alt="Poster ${esc(movie.title)}" onerror="this.style.display='none'">` : ""}<div class="home-feature-caption"><span>TRÊN MÀN ẢNH</span><strong>${esc(movie.title)}</strong></div>`;
      document.querySelector("#feature-count").textContent = `${String(current + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`;
    };
    document.querySelector("#feature-prev").onclick = () => showFeatured(current - 1);
    document.querySelector("#feature-next").onclick = () => showFeatured(current + 1);
    showFeatured(0);
    timer = setInterval(() => showFeatured(current + 1), 6000);
  }
  $("#explore").onclick = () =>
    $("#films").scrollIntoView({ behavior: "smooth" });
  document.querySelectorAll("[data-movie]").forEach(
    (x) =>
      (x.onclick = () => {
        activeMovie = x.dataset.movie;
        navigate("movie");
      }),
  );
}
async function moviePage() {
  const m = movies.find((x) => x.id === activeMovie);
  if (!m) return navigate("home");
  showtimes = await api("/showtimes?movieId=" + encodeURIComponent(m.id));
  layout(
    `<a class="back" href="#" id="back">← Danh sách phim</a><h1 class="page-title">${esc(m.title)}</h1><div class="two movie-detail"><div class="panel"><div class="eyebrow">Chọn suất chiếu</div><p class="muted">${esc(m.genre)} · ${m.duration} phút · ${esc(m.rating)}</p><p>${esc(m.description)}</p><h3>${m.comingSoon ? "Sắp chiếu" : "Suất chiếu sắp tới"}</h3><div class="times">${showtimes.length ? showtimes.map((s) => `<button class="chip" data-show="${s.id}">${date(s.startAt)}<br><small>${esc(s.room)}</small></button>`).join("") : m.comingSoon ? "Lịch chiếu sẽ được cập nhật" : "Chưa có suất chiếu sắp tới"}</div></div><aside class="panel"><h3>Thông tin đặt vé</h3><p class="muted">Chọn suất chiếu, tối đa 6 ghế mỗi đơn. Bạn sẽ xem lại thông tin trước khi chuyển sang VNPay.</p></aside></div>`,
  );
  $("#back").onclick = (e) => {
    e.preventDefault();
    navigate("home");
  };
  document.querySelectorAll("[data-show]").forEach(
    (x) =>
      (x.onclick = () => {
        activeShow = x.dataset.show;
        navigate("seats");
      }),
  );
}
// Đặt vé: chọn ghế rồi chuyển thẳng đến cổng thanh toán.
