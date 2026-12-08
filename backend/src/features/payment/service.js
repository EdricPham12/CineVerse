import {
  vnpDate,
  vnpQuery,
  vnpHash,
  vnpConfigured,
  verifyVnpReply,
  vnpIp,
  parseVnpDate,
} from "./vnpay.js";
import crypto from "node:crypto";
import { sandboxOnly } from "./gateway.js";
import { error } from "../../security.js";
export function paymentService(db, persist, serial, expired) {
  const configured = () => vnpConfigured(process.env);

  // Chỉ phục hồi đơn tự hết hạn nếu ngân hàng ghi nhận trả tiền đúng hạn,
  // đồng thời ghế/tồn kho/lượt voucher chưa được cấp cho đơn khác.
  const canRecoverExpired = (b, values) => {
    const paidAt = parseVnpDate(values.vnp_PayDate);
    if (
      b.status !== "EXPIRED" ||
      !Number.isFinite(paidAt) ||
      paidAt < Math.floor(Date.parse(b.createdAt) / 1000) * 1000 ||
      paidAt > Date.parse(b.expiresAt)
    )
      return false;
    const held = db.bookings.filter(
      (other) =>
        other.id !== b.id &&
        (other.status === "CONFIRMED" ||
          (["PENDING", "AWAITING_PAYMENT"].includes(other.status) &&
            !expired(other))),
    );
    if (
      held.some(
        (other) =>
          other.showtimeId === b.showtimeId &&
          other.seatIds.some((seat) => b.seatIds.includes(seat)),
      )
    )
      return false;
    const show = db.showtimes.find((s) => s.id === b.showtimeId);
    if (
      !show ||
      b.seatIds.some(
        (label) =>
          !db.roomSeats.some(
            (s) =>
              s.roomId === show.roomId &&
              s.label === label &&
              s.type !== "AISLE" &&
              !s.maintenance,
          ),
      )
    )
      return false;
    for (const line of b.snackItems || []) {
      const item = db.concessions.find((item) => item.id === line.id);
      const reserved = held
        .filter(
          (other) =>
            other.status === "AWAITING_PAYMENT" &&
            other.extrasReserved &&
            !other.stockCommitted,
        )
        .reduce(
          (sum, other) =>
            sum +
            (other.snackItems || [])
              .filter((i) => i.id === line.id)
              .reduce((sum, i) => sum + i.quantity, 0),
          0,
        );
      if (
        !item ||
        (item.stock != null && item.stock - reserved < line.quantity)
      )
        return false;
    }
    if (b.voucher) {
      const voucher = db.vouchers.find((v) => v.code === b.voucher),
        used = held.filter(
          (other) => other.voucher === b.voucher && other.status !== "PENDING",
        );
      if (
        !voucher ||
        (voucher.maxUses != null && used.length >= voucher.maxUses) ||
        (voucher.perUser != null &&
          used.filter((other) => other.userId === b.userId).length >=
            voucher.perUser)
      )
        return false;
    }
    return true;
  };

  // Tiếp tục thanh toán dùng lại mã giao dịch và hạn thanh toán của đơn cũ.
  const paymentUrlFor = (b, ref, req) => {
    sandboxOnly();
    const created = new Date(b.createdAt),
      deadline = new Date(b.expiresAt);
    if (!configured()) throw error(503, "VNPay chưa được cấu hình đầy đủ");
    if (
      !Number.isSafeInteger(b.total) ||
      b.total < 5000 ||
      b.total > 1000000000
    )
      throw error(400, "Số tiền thanh toán VNPay không hợp lệ");
    if (
      !Number.isFinite(created.getTime()) ||
      !Number.isFinite(deadline.getTime()) ||
      deadline <= new Date() ||
      deadline <= created
    )
      throw error(409, "Đơn đã hết thời gian thanh toán; vui lòng đặt lại");
    if (!/^[a-z0-9]{1,100}$/i.test(ref))
      throw error(400, "Mã giao dịch VNPay không hợp lệ");
    let returnUrl;
    try {
      returnUrl = new URL(
        "/api/payment/vnpay-return",
        process.env.PUBLIC_BASE_URL,
      );
    } catch {
      throw error(503, "Địa chỉ nhận kết quả VNPay không hợp lệ");
    }
    if (
      !["http:", "https:"].includes(returnUrl.protocol) ||
      returnUrl.href.length > 255
    )
      throw error(503, "Địa chỉ nhận kết quả VNPay không hợp lệ");
    const fields = {
      vnp_Version: "2.1.0",
      vnp_Command: "pay",
      vnp_TmnCode: process.env.VNP_TMN_CODE,
      vnp_Amount: String(b.total * 100),
      vnp_CurrCode: "VND",
      vnp_TxnRef: ref,
      vnp_OrderInfo: `CineVerse ${b.id.slice(0, 8)}`,
      vnp_OrderType: "other",
      vnp_Locale: "vn",
      vnp_ReturnUrl: returnUrl.href,
      vnp_IpAddr: vnpIp(req),
      vnp_CreateDate: vnpDate(new Date(b.createdAt)),
      vnp_ExpireDate: vnpDate(new Date(b.expiresAt)),
    };
    const gateway =
      process.env.VNP_PAYMENT_URL ||
      "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
    return `${gateway}?${vnpQuery(fields)}&vnp_SecureHash=${vnpHash(fields, process.env.VNP_HASH_SECRET)}`;
  };
  const paymentResult = async (values, trusted = false, source = "IPN") =>
    serial(async () => {
      if (!trusted && !verifyVnpReply(values, process.env))
        return { code: "97", message: "Invalid signature" };
      const attempt = db.paymentAttempts.find(
        (a) => a.ref === values.vnp_TxnRef,
      );
      if (!attempt) return { code: "01", message: "Order not found" };
      const booking = db.bookings.find((b) => b.id === attempt.bookingId);
      if (!booking) return { code: "01", message: "Order not found" };
      if (
        String(attempt.amount * 100) !== values.vnp_Amount ||
        attempt.amount !== booking.total
      )
        return { code: "04", message: "Invalid amount" };
      if (attempt.status !== "PENDING")
        return {
          code: "02",
          message: "Already processed",
          bookingId: attempt.bookingId,
        };
      const b = booking;
      if (
        values.vnp_ResponseCode === "00" &&
        values.vnp_TransactionStatus === "00" &&
        (!/^[0-9]{1,15}$/.test(values.vnp_TransactionNo || "") ||
          values.vnp_TransactionNo === "0")
      )
        return { code: "99", message: "Missing transaction number" };
      if (
        values.vnp_TransactionNo &&
        db.paymentAttempts.some(
          (a) =>
            a.ref !== attempt.ref &&
            a.transactionNo === values.vnp_TransactionNo &&
            a.status === "SUCCESS",
        )
      )
        return { code: "99", message: "Duplicate transaction" };
      attempt.transactionNo = values.vnp_TransactionNo || attempt.transactionNo;
      attempt.bankCode = values.vnp_BankCode || attempt.bankCode;
      attempt.payDate = values.vnp_PayDate || attempt.payDate;
      attempt.responseCode = values.vnp_ResponseCode;
      attempt.transactionStatus = values.vnp_TransactionStatus;
      attempt.processedAt = new Date().toISOString();
      const paid =
        values.vnp_ResponseCode === "00" &&
        values.vnp_TransactionStatus === "00";
      const review =
        paid ||
        values.vnp_ResponseCode === "07" ||
        ["04", "07"].includes(values.vnp_TransactionStatus);
      if (
        paid &&
        ((b.status === "AWAITING_PAYMENT" && !expired(b)) ||
          canRecoverExpired(b, values))
      ) {
        b.status = "CONFIRMED";
        b.confirmedAt = new Date().toISOString();
        attempt.status = "SUCCESS";
        if (b.extrasReserved && !b.stockCommitted) {
          for (const line of b.snackItems || []) {
            const item = db.concessions.find((i) => i.id === line.id);
            if (item?.stock != null) item.stock -= line.quantity;
          }
          b.stockCommitted = true;
        }
        if (
          !db.mailOutbox.some(
            (m) => m.bookingId === b.id && m.kind === "PAYMENT",
          )
        )
          db.mailOutbox.push({
            id: crypto.randomUUID(),
            bookingId: b.id,
            kind: "PAYMENT",
            requestKey: "auto",
            status: "PENDING",
            attempts: 0,
            createdAt: new Date().toISOString(),
          });
      } else {
        attempt.status = review ? "REVIEW_REQUIRED" : "FAILED";
        if (b?.status === "AWAITING_PAYMENT")
          b.status = review ? "PAYMENT_REVIEW" : "CANCELLED";
        else if (review && b && ["CANCELLED", "EXPIRED"].includes(b.status))
          b.status = "PAYMENT_REVIEW";
      }
      persist();
      db.auditLogs.push({
        id: crypto.randomUUID(),
        action: "PAYMENT_CALLBACK",
        entityId: attempt.ref,
        detail: {
          status: attempt.status,
          source: trusted ? "QUERYDR" : source,
        },
        createdAt: new Date().toISOString(),
      });
      return { code: "00", message: "Processed", bookingId: attempt.bookingId };
    });
  return { configured, paymentUrlFor, paymentResult };
}
