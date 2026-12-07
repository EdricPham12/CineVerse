import {
  vnpDate,
  vnpQuery,
  vnpHash,
  vnpConfigured,
  verifyVnpReply,
} from "./vnpay.js";
import crypto from "node:crypto";
import { sandboxOnly } from "./gateway.js";
export function paymentService(db, persist, serial, expired) {
  const configured = () => vnpConfigured(process.env);

  // Tiếp tục thanh toán dùng lại mã giao dịch và hạn thanh toán của đơn cũ.
  const paymentUrlFor = (b, ref, req) => {
    sandboxOnly();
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
      vnp_ReturnUrl: `${process.env.PUBLIC_BASE_URL.replace(/\/$/, "")}/api/payment/vnpay-return`,
      vnp_IpAddr:
        req.socket.remoteAddress?.replace("::ffff:", "") || "127.0.0.1",
      vnp_CreateDate: vnpDate(new Date(b.createdAt)),
      vnp_ExpireDate: vnpDate(new Date(b.expiresAt)),
    };
    const gateway =
      process.env.VNP_PAYMENT_URL ||
      "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
    return `${gateway}?${vnpQuery(fields)}&vnp_SecureHash=${vnpHash(fields, process.env.VNP_HASH_SECRET)}`;
  };
  const paymentResult = async (values, trusted = false) =>
    serial(async () => {
      if (!trusted && !verifyVnpReply(values, process.env))
        return { code: "97", message: "Invalid signature" };
      const attempt = db.paymentAttempts.find(
        (a) => a.ref === values.vnp_TxnRef,
      );
      if (!attempt) return { code: "01", message: "Order not found" };
      if (String(attempt.amount * 100) !== values.vnp_Amount)
        return { code: "04", message: "Invalid amount" };
      if (attempt.status !== "PENDING")
        return {
          code: "02",
          message: "Already processed",
          bookingId: attempt.bookingId,
        };
      const b = db.bookings.find((x) => x.id === attempt.bookingId);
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
      if (paid && b && b.status === "AWAITING_PAYMENT" && !expired(b)) {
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
        detail: { status: attempt.status, source: trusted ? "QUERYDR" : "IPN" },
        createdAt: new Date().toISOString(),
      });
      return { code: "00", message: "Processed", bookingId: attempt.bookingId };
    });
  return { configured, paymentUrlFor, paymentResult };
}
