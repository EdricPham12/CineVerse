// Bắp nước và voucher: server tự tính giá, không tin tổng tiền từ trình duyệt.
export const concessions = [
  { id: "popcorn", name: "Bắp rang bơ", price: 49000 },
  { id: "cola", name: "Nước ngọt", price: 35000 },
  { id: "combo", name: "Combo bắp + nước", price: 75000 },
];

export const vouchers = [
  { code: "CINE10", label: "Giảm 10%, tối đa 30.000 ₫" },
  { code: "COMBO20", label: "Giảm 20.000 ₫ khi mua bắp nước từ 75.000 ₫" },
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
  } else if (voucher) fail("Mã voucher không hợp lệ");
  return { items, snackItems, seatTotal, snackTotal, subtotal, voucher, discount, total: subtotal - discount };
}
