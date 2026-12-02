// Bắp nước và voucher: server tự tính giá, không tin tổng tiền từ trình duyệt.
export const concessions = [
  { id: "popcorn", name: "Bắp rang bơ", description: "Bắp nóng cỡ vừa", category: "Bắp", price: 49000 },
  { id: "caramel", name: "Bắp caramel", description: "Giòn ngọt cỡ vừa", category: "Bắp", price: 59000 },
  { id: "cola", name: "Nước ngọt", description: "Ly lạnh cỡ vừa", category: "Nước", price: 35000 },
  { id: "combo", name: "Combo 1 người", description: "1 bắp bơ + 1 nước", category: "Combo", price: 75000 },
  { id: "combo-duo", name: "Combo đôi", description: "2 bắp + 2 nước", category: "Combo", price: 139000 },
  { id: "chicken", name: "Gà giòn", description: "Phần gà giòn và sốt", category: "Đồ ăn", price: 79000 },
  { id: "hotdog", name: "Hot dog", description: "Bánh mì xúc xích", category: "Đồ ăn", price: 55000 },
  { id: "cake", name: "Bánh chocolate", description: "Một lát bánh mềm", category: "Đồ ăn", price: 45000 },
  { id: "nachos", name: "Nachos phô mai", description: "Bánh ngô và sốt phô mai", category: "Đồ ăn", price: 65000 },
];

export const vouchers = [
  { code: "CINE10", label: "Giảm 10%, tối đa 30.000 ₫" },
  { code: "COMBO20", label: "Giảm 20.000 ₫ khi mua bắp nước từ 75.000 ₫" },
  { code: "SAVE15", label: "Giảm 15.000 ₫ cho đơn từ 200.000 ₫" },
  { code: "SNACK10", label: "Giảm 10.000 ₫ khi mua món từ 50.000 ₫" },
];

export function priceOrder(showtime, seatIds, rawSnacks = [], rawVoucher = "") {
  const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };
  if (!Array.isArray(rawSnacks) || rawSnacks.length > concessions.length)
    fail("Danh sách bắp nước không hợp lệ");
  const used = new Set();
  const snackItems = rawSnacks.map((row) => {
    const item = concessions.find((x) => x.id === row?.id);
    if (!item || used.has(item.id) || !Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > 5)
      fail("Số lượng bắp nước không hợp lệ");
    used.add(item.id);
    return { id: item.id, name: item.name, quantity: row.quantity, unitPrice: item.price };
  });
  const items = seatIds.map((seat) => ({
    seat,
    unitPrice: Math.round(showtime.basePrice * (seat[0] === "E" ? 1.4 : 1)),
  }));
  const seatTotal = items.reduce((sum, item) => sum + item.unitPrice, 0);
  const snackTotal = snackItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const subtotal = seatTotal + snackTotal;
  const voucher = String(rawVoucher || "").trim().toUpperCase();
  let discount = 0;
  if (voucher === "CINE10") discount = Math.min(30000, Math.floor(subtotal * 0.1));
  else if (voucher === "COMBO20") {
    if (snackTotal < 75000) fail("COMBO20 cần mua bắp nước từ 75.000 ₫");
    discount = 20000;
  } else if (voucher === "SAVE15") {
    if (subtotal < 200000) fail("SAVE15 cần đơn từ 200.000 ₫");
    discount = 15000;
  } else if (voucher === "SNACK10") {
    if (snackTotal < 50000) fail("SNACK10 cần mua món từ 50.000 ₫");
    discount = 10000;
  } else if (voucher) fail("Mã voucher không hợp lệ");
  return { items, snackItems, seatTotal, snackTotal, subtotal, voucher, discount, total: subtotal - discount };
}
