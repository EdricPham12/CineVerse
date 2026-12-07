import crypto from "node:crypto";
import { vnpDate } from "./vnpay.js";
import { error } from "../../security.js";
const queryKeys = [
  "vnp_RequestId",
  "vnp_Version",
  "vnp_Command",
  "vnp_TmnCode",
  "vnp_TxnRef",
  "vnp_TransactionDate",
  "vnp_CreateDate",
  "vnp_IpAddr",
  "vnp_OrderInfo",
];
const refundKeys = [
  "vnp_RequestId",
  "vnp_Version",
  "vnp_Command",
  "vnp_TmnCode",
  "vnp_TransactionType",
  "vnp_TxnRef",
  "vnp_Amount",
  "vnp_TransactionNo",
  "vnp_TransactionDate",
  "vnp_CreateBy",
  "vnp_CreateDate",
  "vnp_IpAddr",
  "vnp_OrderInfo",
];
const responseKeys = [
  "vnp_ResponseId",
  "vnp_Command",
  "vnp_ResponseCode",
  "vnp_Message",
  "vnp_TmnCode",
  "vnp_TxnRef",
  "vnp_Amount",
  "vnp_BankCode",
  "vnp_PayDate",
  "vnp_TransactionNo",
  "vnp_TransactionType",
  "vnp_TransactionStatus",
  "vnp_OrderInfo",
];
export const pipeHash = (fields, keys, secret) =>
  crypto
    .createHmac("sha512", secret)
    .update(keys.map((k) => fields[k] ?? "").join("|"))
    .digest("hex");
export function verifyGateway(fields, command, env = process.env) {
  const keys =
    command === "querydr"
      ? [...responseKeys, "vnp_PromotionCode", "vnp_PromotionAmount"]
      : responseKeys;
  const actual = fields.vnp_SecureHash || "",
    expected = pipeHash(fields, keys, env.VNP_HASH_SECRET);
  return (
    /^[a-f0-9]{128}$/i.test(actual) &&
    fields.vnp_TmnCode === env.VNP_TMN_CODE &&
    fields.vnp_Command === command &&
    crypto.timingSafeEqual(
      Buffer.from(actual, "hex"),
      Buffer.from(expected, "hex"),
    )
  );
}
export function sandboxOnly() {
  let gateway;
  try {
    gateway = new URL(
      process.env.VNP_PAYMENT_URL ||
        "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html",
    );
  } catch {}
  if (
    gateway?.hostname !== "sandbox.vnpayment.vn" ||
    gateway?.protocol !== "https:"
  )
    throw error(503, "CineVerse chỉ cho phép VNPay Sandbox");
}
export async function gatewayRequest(
  command,
  attempt,
  booking,
  req,
  extra = {},
) {
  sandboxOnly();
  const fields = {
    vnp_RequestId: extra.requestId || crypto.randomBytes(16).toString("hex"),
    vnp_Version: "2.1.0",
    vnp_Command: command,
    vnp_TmnCode: process.env.VNP_TMN_CODE,
    vnp_TxnRef: attempt.ref,
    vnp_TransactionDate:
      attempt.createDate || vnpDate(new Date(booking.createdAt)),
    vnp_CreateDate: vnpDate(new Date()),
    vnp_IpAddr: req.socket.remoteAddress?.replace("::ffff:", "") || "127.0.0.1",
    vnp_OrderInfo: extra.reason || `CineVerse ${command} ${booking.id}`,
  };
  if (command === "refund")
    Object.assign(fields, {
      vnp_TransactionType: extra.full ? "02" : "03",
      vnp_Amount: String(extra.amount * 100),
      vnp_TransactionNo: attempt.transactionNo || "",
      vnp_CreateBy: extra.userId,
    });
  if (command === "querydr" && extra.transactionNo)
    fields.vnp_TransactionNo = extra.transactionNo;
  fields.vnp_SecureHash = pipeHash(
    fields,
    command === "refund" ? refundKeys : queryKeys,
    process.env.VNP_HASH_SECRET,
  );
  let reply;
  try {
    const r = await fetch(
      "https://sandbox.vnpayment.vn/merchant_webapi/api/transaction",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(fields),
        signal: AbortSignal.timeout(20000),
      },
    );
    if (!r.ok) throw Error();
    reply = await r.json();
  } catch {
    throw error(
      503,
      "Chưa nhận được phản hồi VNPay. Không tự động gửi lại yêu cầu hoàn tiền.",
    );
  }
  if (!verifyGateway(reply, command))
    throw error(
      502,
      `VNPay Sandbox trả phản hồi chưa xác thực${/^[0-9]{2}$/.test(reply.vnp_ResponseCode || "") ? " (mã " + reply.vnp_ResponseCode + ")" : ""}. Giữ nguyên trạng thái để đối soát, không tự xác nhận thanh toán/hoàn tiền.`,
    );
  if (
    reply.vnp_TxnRef !== attempt.ref ||
    String(reply.vnp_Amount) !==
      String((command === "refund" ? extra.amount : attempt.amount) * 100)
  )
    throw error(
      502,
      "Phản hồi VNPay không hợp lệ về chữ ký, mã giao dịch hoặc số tiền",
    );
  return reply;
}
