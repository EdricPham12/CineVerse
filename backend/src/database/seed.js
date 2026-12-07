import crypto from "node:crypto";
import { featuredMovies } from "../catalog.js";
export function initialize(input) {
  const seed = () => ({
    users: [],
    movies: [
      {
        id: "m1",
        title: "Thành Phố Sau Cơn Mưa",
        genre: "Tâm lý · Lãng mạn",
        duration: 118,
        rating: "T13",
        description:
          "Một cuộc gặp tình cờ đưa hai người trẻ trở lại những điều họ từng bỏ lỡ.",
        color: "#9f4662",
        published: true,
      },
      {
        id: "m2",
        title: "Dấu Vết Trong Đêm",
        genre: "Bí ẩn · Giật gân",
        duration: 105,
        rating: "T16",
        description: "Một vụ mất tích kéo theo những bí mật của cả thành phố.",
        color: "#3c596b",
        published: true,
      },
      {
        id: "m3",
        title: "Hành Trình Ánh Sao",
        genre: "Phiêu lưu · Khoa học viễn tưởng",
        duration: 132,
        rating: "P",
        description:
          "Chuyến đi vượt ngoài dải ngân hà để tìm một ngôi nhà mới.",
        color: "#b27a42",
        published: true,
      },
    ],
    showtimes: [],
    bookings: [],
    idempotency: [],
  });
  const db = input || seed();
  db.otps ||= [];
  db.paymentAttempts ||= [];
  db.ticketChecks ||= [];
  for (const movie of featuredMovies) {
    const existing = db.movies.find((m) => m.id === movie.id);
    if (!existing) db.movies.push(movie);
  }
  // Ẩn phim đã rời danh sách biên tập; giữ bản ghi cũ để vé đã mua vẫn xem được.
  const activeCatalogIds = new Set(featuredMovies.map((movie) => movie.id));
  for (const movie of db.movies)
    if (/^(now|soon)\d+$/.test(movie.id) && !activeCatalogIds.has(movie.id))
      movie.published = false;
  for (const movie of db.movies)
    if (
      ["m1", "m2", "m3"].includes(movie.id) &&
      !db.bookings.some((b) => b.movieId === movie.id)
    )
      movie.published = false;
  if (!db.showtimes.length && process.env.NO_SEED_SHOWTIMES !== "1") {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let d = 0; d < 5; d++)
      for (let j = 0; j < 3; j++) {
        const movie = db.movies[j];
        const start = new Date(today);
        start.setDate(start.getDate() + d);
        start.setHours(13 + j * 3, 30, 0, 0);
        if (start.getTime() > Date.now())
          db.showtimes.push({
            id: crypto.randomUUID(),
            movieId: movie.id,
            room: `Phòng ${j + 1}`,
            startAt: start.toISOString(),
            basePrice: 85000,
          });
      }
  }
  if (process.env.NO_SEED_SHOWTIMES !== "1")
    for (const movie of featuredMovies) {
      if (movie.comingSoon) continue;
      if (
        db.showtimes.some(
          (s) => s.movieId === movie.id && new Date(s.startAt) > new Date(),
        )
      )
        continue;
      for (let d = 0; d < 5; d++) {
        const start = new Date();
        start.setDate(start.getDate() + d);
        start.setHours(11 + (featuredMovies.indexOf(movie) % 3) * 4, 30, 0, 0);
        if (start > Date.now())
          db.showtimes.push({
            id: crypto.randomUUID(),
            movieId: movie.id,
            room: `Phòng ${4 + featuredMovies.indexOf(movie)}`,
            startAt: start.toISOString(),
            basePrice: 85000,
          });
      }
    }
  return db;
}
