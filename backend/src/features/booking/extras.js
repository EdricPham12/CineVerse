// Bắp nước và voucher: server tự tính giá, không tin tổng tiền từ trình duyệt.
export const concessions = [
  {
    id: "popcorn",
    name: "Bắp rang bơ",
    description: "Bắp nóng cỡ vừa",
    category: "Bắp",
    price: 49000,
  },
  {
    id: "caramel",
    name: "Bắp caramel",
    description: "Giòn ngọt cỡ vừa",
    category: "Bắp",
    price: 59000,
  },
  {
    id: "cola",
    name: "Nước ngọt",
    description: "Ly lạnh cỡ vừa",
    category: "Nước",
    price: 35000,
  },
  {
    id: "combo",
    name: "Combo 1 người",
    description: "1 bắp bơ + 1 nước",
    category: "Combo",
    price: 75000,
  },
  {
    id: "combo-duo",
    name: "Combo đôi",
    description: "2 bắp + 2 nước",
    category: "Combo",
    price: 139000,
  },
  {
    id: "chicken",
    name: "Gà giòn",
    description: "Phần gà giòn và sốt",
    category: "Đồ ăn",
    price: 79000,
  },
  {
    id: "hotdog",
    name: "Hot dog",
    description: "Bánh mì xúc xích",
    category: "Đồ ăn",
    price: 55000,
  },
  {
    id: "cake",
    name: "Bánh chocolate",
    description: "Một lát bánh mềm",
    category: "Đồ ăn",
    price: 45000,
  },
  {
    id: "nachos",
    name: "Nachos phô mai",
    description: "Bánh ngô và sốt phô mai",
    category: "Đồ ăn",
    price: 65000,
  },
];

export const vouchers = [
  { code: "CINE10", label: "Giảm 10%, tối đa 30.000 ₫" },
  { code: "COMBO20", label: "Giảm 20.000 ₫ khi mua bắp nước từ 75.000 ₫" },
  { code: "SAVE15", label: "Giảm 15.000 ₫ cho đơn từ 200.000 ₫" },
  { code: "SNACK10", label: "Giảm 10.000 ₫ khi mua món từ 50.000 ₫" },
];

export function priceOrder(
  showtime,
  seatIds,
  rawSnacks = [],
  rawVoucher = "",
  catalog = { concessions, vouchers, bookings: [] },
) {
  const fail = (message) => {
    throw Object.assign(new Error(message), { status: 400 });
  };
  if (!Array.isArray(rawSnacks) || rawSnacks.length > 50)
    fail("Danh sách bắp nước không hợp lệ");
  const reserved = (id) =>
    (catalog.bookings || [])
      .filter(
        (b) =>
          b.id !== catalog.bookingId &&
          b.extrasReserved &&
          b.status === "AWAITING_PAYMENT" &&
          new Date(b.expiresAt) > Date.now(),
      )
      .reduce(
        (sum, b) =>
          sum +
          (b.snackItems || [])
            .filter((s) => s.id === id)
            .reduce((n, s) => n + s.quantity, 0),
        0,
      );
  const seen = new Set();
  const snackItems = rawSnacks.map((row) => {
    const item = catalog.concessions.find((s) => s.id === row?.id);
    if (!item || item.active === false)
      fail("Món đã ngừng bán hoặc không tồn tại");
    if (
      seen.has(item.id) ||
      !Number.isInteger(row.quantity) ||
      row.quantity < 1 ||
      row.quantity > 20
    )
      fail("Mỗi món chọn từ 1 đến 20 phần, không trùng dòng");
    seen.add(item.id);
    if (item.stock != null && item.stock - reserved(item.id) < row.quantity)
      fail(`${item.name} không đủ tồn kho`);
    return {
      id: item.id,
      name: item.name,
      quantity: row.quantity,
      unitPrice: item.price,
    };
  });
  const items = seatIds.map((seat) => ({
    seat,
    unitPrice:
      showtime.seatPrices?.[seat] ??
      Math.round(showtime.basePrice * (seat[0] === "E" ? 1.4 : 1)),
  }));
  const seatTotal = items.reduce((sum, i) => sum + i.unitPrice, 0),
    snackTotal = snackItems.reduce(
      (sum, i) => sum + i.unitPrice * i.quantity,
      0,
    ),
    subtotal = seatTotal + snackTotal;
  const voucher = String(rawVoucher || "")
    .trim()
    .toUpperCase();
  let discount = 0;
  if (voucher) {
    const entry = catalog.vouchers.find((v) => v.code === voucher),
      now = Date.now();
    if (!entry || entry.active === false)
      fail("Voucher không tồn tại hoặc đã ngừng áp dụng");
    if (entry.startsAt && Date.parse(entry.startsAt) > now)
      fail("Voucher chưa đến thời gian áp dụng");
    if (entry.endsAt && Date.parse(entry.endsAt) <= now)
      fail("Voucher đã hết hạn");
    const usage = (catalog.bookings || []).filter(
      (b) =>
        b.id !== catalog.bookingId &&
        b.voucher === voucher &&
        (b.status === "CONFIRMED" ||
          (b.status === "AWAITING_PAYMENT" && new Date(b.expiresAt) > now)),
    );
    if (entry.maxUses != null && usage.length >= entry.maxUses)
      fail("Voucher đã hết lượt sử dụng");
    if (
      entry.perUser != null &&
      usage.filter((b) => b.userId === catalog.userId).length >= entry.perUser
    )
      fail("Bạn đã dùng hết lượt voucher này");
    const rule = entry.rules || {};
    if (subtotal < (rule.minOrder || 0))
      fail(`Voucher cần đơn từ ${rule.minOrder.toLocaleString("vi-VN")} ₫`);
    if (snackTotal < (rule.minSnack || 0))
      fail(
        `Voucher cần bắp nước từ ${rule.minSnack.toLocaleString("vi-VN")} ₫`,
      );
    if (rule.movieIds?.length && !rule.movieIds.includes(showtime.movieId))
      fail("Voucher không áp dụng cho phim này");
    discount =
      rule.type === "PERCENT"
        ? Math.floor((subtotal * rule.value) / 100)
        : rule.type === "FIXED"
          ? rule.value
          : 0;
    discount = Math.min(subtotal, discount, rule.cap ?? subtotal);
  }
  return {
    items,
    snackItems,
    seatTotal,
    snackTotal,
    subtotal,
    voucher,
    discount,
    total: subtotal - discount,
  };
}
// Only the seed uses these defaults; runtime reads the catalog and rules from PostgreSQL.
const legacyRules = {
  CINE10: { type: "PERCENT", value: 10, cap: 30000 },
  COMBO20: { type: "FIXED", value: 20000, minSnack: 75000 },
  SAVE15: { type: "FIXED", value: 15000, minOrder: 200000 },
  SNACK10: { type: "FIXED", value: 10000, minSnack: 50000 },
};
for (const v of vouchers) v.rules = legacyRules[v.code];
export function publicExtras(db, userId) {
  const eligible = db.bookings.filter(
    (b) =>
      b.status === "CONFIRMED" ||
      (b.status === "AWAITING_PAYMENT" && Date.parse(b.expiresAt) > Date.now()),
  );
  return {
    concessions: db.concessions
      .filter((s) => s.active !== false)
      .map((s) => ({
        ...s,
        available:
          s.stock == null
            ? null
            : Math.max(
                0,
                s.stock -
                  db.bookings
                    .filter(
                      (b) =>
                        b.extrasReserved &&
                        b.status === "AWAITING_PAYMENT" &&
                        new Date(b.expiresAt) > Date.now(),
                    )
                    .reduce(
                      (sum, b) =>
                        sum +
                        (b.snackItems || [])
                          .filter((i) => i.id === s.id)
                          .reduce((n, i) => n + i.quantity, 0),
                      0,
                    ),
              ),
      })),
    vouchers: db.vouchers.filter(
      (v) =>
        v.active !== false &&
        (!v.startsAt || Date.parse(v.startsAt) <= Date.now()) &&
        (!v.endsAt || Date.parse(v.endsAt) > Date.now()) &&
        (v.maxUses == null ||
          eligible.filter((b) => b.voucher === v.code).length < v.maxUses) &&
        (v.perUser == null ||
          !userId ||
          eligible.filter((b) => b.voucher === v.code && b.userId === userId)
            .length < v.perUser),
    ),
  };
}
