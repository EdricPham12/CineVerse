const movieDuration = (movie) =>
  movie.durationVerified === false
    ? "Thời lượng đang cập nhật"
    : `${movie.duration} phút`;
const movieRating = (movie) =>
  movie.ratingVerified === false ? "" : movie.rating;
const movieRelease = (movie) =>
  movie.releaseDate
    ? new Date(`${movie.releaseDate}T00:00:00`).toLocaleDateString("vi-VN")
    : null;

async function home() {
  layout(
    '<section class="loading-grid" aria-label="Đang tải phim" aria-busy="true">' +
      Array.from({ length: 6 }, () => '<div class="skeleton"></div>').join("") +
      "</section>",
  );
  movies = await api("/movies");
  const featured = movies
    .filter((m) => m.poster)
    .sort((a, b) => b.bookingCount - a.bookingCount);
  const lead = featured[0] || movies[0];
  layout(
    `<div class="home-page"><section class="home-hero"><div class="home-hero-copy"><div class="home-kicker"><span class="home-dot"></span> CineVerse / Lịch chiếu</div><h1>Hẹn nhau<br><em>ở rạp phim.</em></h1><p>Phim hay, ghế đẹp và bắp nước đã sẵn sàng cho buổi hẹn của bạn.</p><button class="home-hero-action" id="explore">Xem phim đang chiếu <span aria-hidden="true">↗</span></button><div class="home-hero-foot">PHIM NỔI BẬT <span>01 / ${String(featured.length).padStart(2, "0")}</span></div></div><div class="home-feature" style="background-color:${esc(lead?.color || "#272b35")}">${lead?.poster ? `<img src="${esc(lead.poster)}" alt="Poster ${esc(lead.title)}">` : ""}<div class="home-feature-caption"><span>TRÊN MÀN ẢNH</span><strong>${esc(lead?.title || "CineVerse")}</strong></div></div></section><section class="movie-section" id="films"><div class="movie-section-head"><div><div class="home-kicker"><span class="home-dot"></span> Chọn bộ phim của bạn</div><h2>Danh sách phim<span class="movie-count">${String(movies.length).padStart(2, "0")}</span></h2></div><p>Chọn phim theo lịch chiếu và thể loại yêu thích</p></div><div class="movie-grid">${movies.map((m, i) => `<article class="movie-card"><div class="movie-poster" style="background-color:${esc(m.color || "#242832")}"><img src="${esc(m.poster || "/assets/poster-fallback.svg")}" alt="Poster ${esc(m.title)}" loading="lazy"><span class="movie-number">${String(i + 1).padStart(2, "0")}</span><span class="movie-rating">${esc(movieRating(m))}</span></div><div class="movie-info"><div class="movie-genre">${esc(m.genre)} <span>·</span> ${movieDuration(m)}</div><h3 title="${esc(m.title)}">${esc(m.title)}</h3><p>${esc(m.description)}</p><button class="movie-action" data-movie="${esc(m.id)}">${m.comingSoon ? "Xem thông tin" : "Xem lịch chiếu"} <span aria-hidden="true">↗</span></button></div></article>`).join("")}</div></section></div>`,
  );
  // Tìm phim và lọc danh sách phim hot do CineVerse chọn.
  const hotMovies = featured
    .filter((movie) => !movie.comingSoon && movie.bookingCount > 0)
    .slice(0, 8);
  const hotIds = new Set(hotMovies.map((movie) => movie.id));
  document
    .querySelector(".home-hero")
    .insertAdjacentHTML(
      "afterend",
      `<section class="hot-section"><div class="hot-head"><div><span>ĐƯỢC QUAN TÂM</span><h2>Phim nổi bật</h2></div><div class="hot-arrows"><button id="hot-prev" aria-label="Cuộn phim sang trái">←</button><button id="hot-next" aria-label="Cuộn phim sang phải">→</button></div></div><div class="hot-track">${hotMovies.map((movie) => `<button class="hot-card" data-hot-movie="${esc(movie.id)}"><img src="${esc(movie.poster)}" alt="Poster ${esc(movie.title)}" loading="lazy"><span class="hot-card-info"><b>${esc(movie.title)}</b><small>${esc(movie.genre)}${movieRating(movie) ? ` · ${esc(movieRating(movie))}` : ""}</small></span></button>`).join("")}</div></section>`,
    );
  document.querySelectorAll("[data-hot-movie]").forEach(
    (button) =>
      (button.onclick = () => {
        activeMovie = button.dataset.hotMovie;
        navigate("movie");
      }),
  );
  const hotTrack = document.querySelector(".hot-track");
  if (!hotMovies.length)
    hotTrack.innerHTML =
      '<p class="muted">Phim nổi bật sẽ xuất hiện khi có vé được thanh toán.</p>';
  $("#hot-prev").onclick = () =>
    hotTrack.scrollBy({ left: -520, behavior: "smooth" });
  $("#hot-next").onclick = () =>
    hotTrack.scrollBy({ left: 520, behavior: "smooth" });
  const cards = [...document.querySelectorAll(".movie-card")];
  document
    .querySelector(".movie-section-head")
    .insertAdjacentHTML(
      "afterend",
      `<div class="movie-tools"><div class="movie-filters"><button class="active" data-filter="now">Đang chiếu</button><button data-filter="soon">Sắp chiếu</button><button data-filter="hot">Phim hot</button><button data-filter="all">Tất cả</button></div><div class="movie-inputs"><select id="genre-filter" aria-label="Lọc theo thể loại"><option value="">Mọi thể loại</option>${["Hành động", "Hài", "Kinh dị", "Tình cảm", "Tâm lý", "Hoạt hình", "Gia đình", "Khoa học viễn tưởng"].map((genre) => `<option>${genre}</option>`).join("")}</select><input id="movie-search" type="search" placeholder="Tìm tên phim..." aria-label="Tìm kiếm phim"></div></div><p id="movie-empty" class="movie-empty" hidden>Không tìm thấy phim phù hợp.</p>`,
    );
  document
    .querySelector(".movie-inputs")
    .insertAdjacentHTML(
      "beforeend",
      '<select id="movie-sort" aria-label="Sắp xếp phim"><option value="popular">Đặt vé nhiều nhất</option><option value="title">Tên A–Z</option><option value="duration">Thời lượng</option></select>',
    );
  $("#movie-sort").onchange = () => {
    const sorted = cards
      .map((card, index) => ({ card, movie: movies[index] }))
      .sort((a, b) =>
        $("#movie-sort").value === "title"
          ? a.movie.title.localeCompare(b.movie.title, "vi")
          : $("#movie-sort").value === "duration"
            ? a.movie.duration - b.movie.duration
            : b.movie.bookingCount - a.movie.bookingCount,
      );
    for (const { card } of sorted)
      document.querySelector(".movie-grid").append(card);
  };
  cards.forEach((card, index) => {
    if (movies[index].comingSoon)
      card
        .querySelector(".movie-poster")
        .insertAdjacentHTML(
          "beforeend",
          '<span class="soon-tag">SẮP CHIẾU</span>',
        );
    if (hotIds.has(movies[index].id))
      card
        .querySelector(".movie-poster")
        .insertAdjacentHTML("beforeend", '<span class="hot-tag">HOT</span>');
  });
  let selectedFilter = "now";
  const normalize = (value) =>
    value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");
  const filterMovies = () => {
    const query = normalize($("#movie-search").value.trim());
    let count = 0;
    cards.forEach((card, index) => {
      const movie = movies[index];
      const genre = normalize($("#genre-filter").value);
      const visible =
        (selectedFilter === "all" ||
          (selectedFilter === "hot" && hotIds.has(movie.id)) ||
          (selectedFilter === "now" && !movie.comingSoon) ||
          (selectedFilter === "soon" && movie.comingSoon)) &&
        normalize(`${movie.title} ${movie.genre}`).includes(query) &&
        normalize(movie.genre).includes(genre);
      card.hidden = !visible;
      if (visible) count++;
    });
    $("#movie-empty").hidden = count > 0;
  };
  $("#movie-search").oninput = filterMovies;
  $("#genre-filter").onchange = filterMovies;
  document.querySelectorAll("[data-filter]").forEach(
    (button) =>
      (button.onclick = () => {
        selectedFilter = button.dataset.filter;
        document
          .querySelectorAll("[data-filter]")
          .forEach((item) => item.classList.toggle("active", item === button));
        filterMovies();
      }),
  );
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
      hero.innerHTML = `${movie.poster ? `<img src="${esc(movie.poster)}" alt="Poster ${esc(movie.title)}">` : ""}<div class="home-feature-caption"><span>TRÊN MÀN ẢNH</span><strong>${esc(movie.title)}</strong></div>`;
      document.querySelector("#feature-count").textContent =
        `${String(current + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`;
    };
    document.querySelector("#feature-prev").onclick = () =>
      showFeatured(current - 1);
    document.querySelector("#feature-next").onclick = () =>
      showFeatured(current + 1);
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
  if (!movies.length) movies = await api("/movies");
  const m = movies.find((x) => x.id === activeMovie);
  if (!m) return navigate("home");
  showtimes = m.salesOpen
    ? await api("/showtimes?movieId=" + encodeURIComponent(m.id))
    : [];
  const related = movies
    .filter(
      (x) =>
        x.id !== m.id && x.genre.split(" · ").some((g) => m.genre.includes(g)),
    )
    .slice(0, 4);
  let trailer = null;
  try {
    const url = new URL(m.trailer);
    const id =
      url.hostname === "youtu.be"
        ? url.pathname.slice(1)
        : url.searchParams.get("v");
    if (/^[a-zA-Z0-9_-]{11}$/.test(id))
      trailer = "https://www.youtube-nocookie.com/embed/" + id;
  } catch {}
  layout(
    `<section class="detail-hero"><img class="detail-backdrop" src="${esc(m.backdrop || m.poster || "/assets/poster-fallback.svg")}" alt=""><div class="detail-content"><img class="detail-poster" src="${esc(m.poster || "/assets/poster-fallback.svg")}" alt="Poster ${esc(m.title)}"><div><div class="eyebrow">CINEVERSE / ${m.comingSoon ? "SẮP CHIẾU" : "ĐANG CHIẾU"}</div><h1>${esc(m.title)}</h1><p class="detail-tags">${movieRating(m) ? `${esc(movieRating(m))} · ` : ""}${esc(m.genre)} · ${movieDuration(m)}</p><dl class="movie-facts">${[
      ["Đạo diễn", m.director],
      ["Diễn viên", Array.isArray(m.cast) ? m.cast.join(", ") : m.cast],
      ["Quốc gia", m.country],
      ["Khởi chiếu", movieRelease(m)],
    ]
      .map(
        ([k, v]) =>
          `<div><dt>${k}</dt><dd>${esc(v || "Chưa cập nhật")}</dd></div>`,
      )
      .join(
        "",
      )}</dl><h2>Nội dung</h2><p class="muted">${esc(m.description || "Nội dung chưa được cập nhật.")}</p>${m.comingSoon ? '<button class="primary" id="subscribe">Nhận thông báo mở bán</button>' : ""}</div></div></section>${trailer ? `<details class="panel trailer-panel"><summary>Xem trailer</summary><iframe src="${esc(trailer)}" title="Trailer ${esc(m.title)}" loading="lazy" allowfullscreen></iframe></details>` : '<p class="muted">Trailer chính thức chưa được cập nhật.</p>'}<section class="panel showtime-panel"><div class="eyebrow">Lịch chiếu</div><h2>Chọn buổi chiếu của bạn</h2><p class="muted">Lịch và giá minh họa tại CineVerse. Giá cuối cùng phụ thuộc loại ghế.</p><div class="showtime-tools"><label>Ngày chiếu<select id="show-date"><option value="">Tất cả ngày</option>${[...new Set(showtimes.map((s) => new Date(s.startAt).toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" })))].map((d) => `<option value="${d}">${d}</option>`).join("")}</select></label><label>Rạp<select id="show-cinema"><option value="">Tất cả rạp</option>${[...new Set(showtimes.map((s) => s.cinema || "Chưa cập nhật"))].map((c) => `<option>${esc(c)}</option>`).join("")}</select></label></div><div id="schedule"></div></section>${related.length ? `<section class="related"><h2>Có thể bạn cũng thích</h2><div class="related-grid">${related.map((movie) => `<button class="related-card" data-related="${esc(movie.id)}"><img src="${esc(movie.poster || "/assets/poster-fallback.svg")}" alt=""><strong>${esc(movie.title)}</strong></button>`).join("")}</div></section>` : ""}`,
  );
  $("#subscribe")?.addEventListener("click", async () => {
    if (!session) {
      sessionStorage.setItem("cinema-return-movie", m.id);
      return navigate("login");
    }
    try {
      const response = await api(
        `/movies/${encodeURIComponent(m.id)}/subscribe`,
        { method: "POST", body: "{}" },
      );
      toast(response.message);
    } catch (e) {
      toast(e);
    }
  });
  const render = () => {
    const day = $("#show-date").value,
      cinema = $("#show-cinema").value;
    const list = showtimes.filter(
      (s) =>
        (!day ||
          new Date(s.startAt).toLocaleDateString("en-CA", {
            timeZone: "Asia/Ho_Chi_Minh",
          }) === day) &&
        (!cinema || (s.cinema || "Chưa cập nhật") === cinema),
    );
    const groups = new Map();
    for (const s of list) {
      const key = `${new Date(s.startAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} · ${s.cinema || "Chưa cập nhật"} · ${s.room}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(s);
    }
    $("#schedule").innerHTML = list.length
      ? [...groups]
          .map(
            ([key, shows]) =>
              `<h3>${esc(key)}</h3><div class="times">${shows.map((s) => `<button class="chip" data-show="${esc(s.id)}" ${s.available === 0 ? "disabled" : ""}><strong>${new Date(s.startAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" })}</strong><br><small>Từ ${money(s.basePrice)} · ${s.available} ghế trống</small></button>`).join("")}</div>`,
          )
          .join("")
      : `<p class="notice">${m.comingSoon ? "Phim chưa mở bán. Đăng ký để nhận thông báo." : "Chưa có suất chiếu phù hợp."}</p>`;
    document.querySelectorAll("[data-show]").forEach(
      (button) =>
        (button.onclick = () => {
          activeShow = button.dataset.show;
          selected.clear();
          orderExtras = { snacks: new Map(), voucher: "" };
          navigate("seats");
        }),
    );
  };
  $("#show-date").onchange = render;
  $("#show-cinema").onchange = render;
  render();
  document.querySelectorAll("[data-related]").forEach(
    (button) =>
      (button.onclick = () => {
        activeMovie = button.dataset.related;
        navigate("movie");
      }),
  );
}
