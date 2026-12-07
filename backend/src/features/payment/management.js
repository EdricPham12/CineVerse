import crypto from "node:crypto";
import { error, passwordMatches } from "../../security.js";
import { audit, number, text } from "../operations/catalog.js";
import { gatewayRequest } from "./gateway.js";

export function paymentManagement(
  db,
  persist,
  accounts,
  store,
  service,
  bookingView,
  requestGateway = gatewayRequest,
) {
  const pending = (b) =>
    db.refunds.some(
      (r) =>
        r.bookingId === b.id &&
        ["CREATED", "SUBMITTING", "UNKNOWN"].includes(r.status),
    );
  const allowed = (b) => {
    if (!b || !["CONFIRMED", "PAYMENT_REVIEW"].includes(b.status))
      throw error(409, "Đơn không đủ điều kiện hoàn tiền");
    if (
      b.status === "CONFIRMED" &&
      (new Date(b.startAt) <= new Date() ||
        db.ticketChecks.some((t) =>
          bookingView(b).tickets.some((x) => x.code === t.code),
        ) ||
        b.snacksDeliveredAt)
    )
      throw error(
        409,
        "Không hoàn tiền tự động sau giờ chiếu, đã kiểm vé hoặc đã giao món",
      );
  };
  const applyRefund = (r, b, reply) => {
    if (
      reply.vnp_ResponseCode === "00" &&
      reply.vnp_TransactionStatus === "00" &&
      !/^[0-9]{1,15}$/.test(String(reply.vnp_TransactionNo || ""))
    )
      throw error(502, "VNPay chưa trả mã giao dịch hoàn tiền hợp lệ");
    if (
      reply.vnp_ResponseCode === "00" &&
      reply.vnp_TransactionStatus === "00" &&
      db.refunds.some(
        (other) =>
          other.id !== r.id &&
          other.status === "SUCCESS" &&
          other.gatewayReply?.vnp_TransactionNo === reply.vnp_TransactionNo,
      )
    )
      throw error(409, "Mã hoàn tiền VNPay đã được ghi nhận cho yêu cầu khác");
    r.gatewayReply = reply;
    r.updatedAt = new Date().toISOString();
    if (
      reply.vnp_ResponseCode === "00" &&
      reply.vnp_TransactionStatus === "00"
    ) {
      r.status = "SUCCESS";
      b.refundedAmount = (b.refundedAmount || 0) + r.amount;
      if (b.refundedAmount === b.total) {
        b.status = "REFUNDED";
        if (b.stockCommitted && !b.snacksDeliveredAt) {
          for (const line of b.snackItems || []) {
            const item = db.concessions.find((s) => s.id === line.id);
            if (item?.stock != null) item.stock += line.quantity;
          }
          b.stockCommitted = false;
        }
      }
    } else
      r.status = ["05", "06"].includes(reply.vnp_TransactionStatus)
        ? "UNKNOWN"
        : "FAILED";
    persist();
  };
  const reconcile = async (attempt, booking, req) => {
    const reply = await requestGateway("querydr", attempt, booking, req);
    attempt.lastQuery = reply;
    persist();
    if (
      reply.vnp_ResponseCode === "00" &&
      reply.vnp_TransactionType === "01" &&
      ["00", "02", "04", "07"].includes(reply.vnp_TransactionStatus)
    )
      await service.paymentResult(
        {
          ...reply,
          vnp_ResponseCode:
            reply.vnp_TransactionStatus === "00"
              ? "00"
              : ["04", "07"].includes(reply.vnp_TransactionStatus)
                ? "07"
                : "24",
        },
        true,
      );
    return reply;
  };
  async function route(req, res, p, method, read, json) {
    const customer = p.match(/^\/api\/bookings\/([^/]+)\/reconcile$/);
    const query = p.match(/^\/api\/admin\/payments\/([^/]+)\/query$/);
    if (method === "POST" && (customer || query)) {
      const user = query ? accounts.admin(req) : accounts.auth(req),
        booking = customer
          ? db.bookings.find(
              (b) => b.id === customer[1] && b.userId === user.id,
            )
          : db.bookings.find(
              (b) =>
                b.id ===
                db.paymentAttempts.find((a) => a.ref === query[1])?.bookingId,
            );
      if (!booking) throw error(404, "Không tìm thấy đơn");
      const attempt = db.paymentAttempts.find(
        (a) => a.bookingId === booking.id && (!query || a.ref === query[1]),
      );
      if (!attempt) throw error(404, "Không tìm thấy giao dịch");
      const reply = await reconcile(attempt, booking, req);
      audit(db, user, "PAYMENT_QUERY", attempt.ref, {
        responseCode: reply.vnp_ResponseCode,
      });
      json(res, 200, { reply, booking: bookingView(booking) });
      return true;
    }
    if (method === "POST" && p === "/api/admin/refunds") {
      const user = accounts.admin(req),
        v = await read(req),
        b = db.bookings.find((b) => b.id === v.bookingId);
      allowed(b);
      const amount = number(v.amount, "Tiền hoàn", 1, b.total),
        committed = db.refunds
          .filter(
            (r) =>
              r.bookingId === b.id &&
              !["FAILED", "CANCELLED"].includes(r.status),
          )
          .reduce((s, r) => s + r.amount, 0);
      if (committed + amount > b.total)
        throw error(
          409,
          "Số tiền vượt quá phần còn được hoàn hoặc đang có yêu cầu chờ xử lý",
        );
      const r = {
        id: crypto.randomBytes(16).toString("hex"),
        bookingId: b.id,
        userId: user.id,
        amount,
        reason: text(v.reason, "Lý do hoàn tiền", 200).replaceAll("|", "/"),
        status: "CREATED",
        createdAt: new Date().toISOString(),
      };
      db.refunds.push(r);
      audit(db, user, "REFUND_CREATE", r.id, { amount, bookingId: b.id });
      persist();
      json(res, 201, r);
      return true;
    }
    const action = p.match(
      /^\/api\/admin\/refunds\/([^/]+)\/(execute|reconcile|cancel)$/,
    );
    if (method === "POST" && action) {
      const user = accounts.admin(req),
        r = db.refunds.find((r) => r.id === action[1]);
      if (!r) throw error(404, "Không tìm thấy yêu cầu hoàn tiền");
      const b = db.bookings.find((b) => b.id === r.bookingId),
        attempt = db.paymentAttempts.find(
          (a) =>
            a.bookingId === b.id &&
            ["SUCCESS", "REVIEW_REQUIRED"].includes(a.status),
        );
      if (action[2] === "cancel") {
        if (r.status !== "CREATED")
          throw error(409, "Không thể hủy yêu cầu đã gửi VNPay");
        r.status = "CANCELLED";
        audit(db, user, "REFUND_CANCEL", r.id);
        persist();
        json(res, 200, r);
        return true;
      }
      if (!attempt)
        throw error(409, "Chưa có giao dịch thu tiền được xác nhận");
      if (action[2] === "reconcile") {
        if (!["UNKNOWN", "SUBMITTING"].includes(r.status))
          throw error(409, "Yêu cầu không cần đối soát");
        const body = await read(req),
          transactionNo =
            r.gatewayReply?.vnp_TransactionNo || body.transactionNo;
        if (
          !/^[0-9]{1,15}$/.test(String(transactionNo || "")) ||
          String(transactionNo) === String(attempt.transactionNo)
        )
          throw error(
            400,
            "Cần mã giao dịch hoàn tiền từ cổng merchant VNPay, không dùng mã thanh toán gốc",
          );
        const reply = await requestGateway(
          "querydr",
          { ...attempt, amount: r.amount },
          b,
          req,
          { transactionNo: String(transactionNo) },
        );
        if (
          !["02", "03"].includes(reply.vnp_TransactionType) ||
          String(reply.vnp_TransactionNo) !== String(transactionNo)
        )
          throw error(
            409,
            "VNPay chưa xác nhận giao dịch hoàn tiền này; giữ nguyên trạng thái chờ đối soát",
          );
        applyRefund(r, b, reply);
        audit(db, user, "REFUND_RECONCILE", r.id);
        json(res, 200, r);
        return true;
      }
      const v = await read(req);
      if (r.status !== "CREATED")
        throw error(409, "Yêu cầu đã gửi hoặc đã xử lý; không hoàn tiền lặp");
      allowed(b);
      if (
        v.confirmRefund !== r.id ||
        !(await passwordMatches(v.password, user))
      )
        throw error(403, "Cần xác nhận mã yêu cầu và mật khẩu quản trị viên");
      r.status = "SUBMITTING";
      r.submittedAt = new Date().toISOString();
      audit(db, user, "REFUND_EXECUTE", r.id, { amount: r.amount });
      persist();
      // The intent MUST commit before any money-moving network request. Ambiguous calls never retry automatically.
      store.afterCommit(async () => {
        let reply, failure;
        try {
          reply = await requestGateway("refund", attempt, b, req, {
            requestId: r.id,
            reason: r.reason,
            userId: user.id,
            amount: r.amount,
            full: r.amount === b.total,
          });
        } catch (e) {
          failure = e;
        }
        await store.request(
          () => {
            const current = db.refunds.find((x) => x.id === r.id),
              order = db.bookings.find((x) => x.id === r.bookingId);
            if (current.status !== "SUBMITTING") return;
            if (failure) {
              current.status = "UNKNOWN";
              current.error = failure.message;
              persist();
            } else {
              try {
                applyRefund(current, order, reply);
              } catch (e) {
                current.status = "UNKNOWN";
                current.error = e.message;
                persist();
              }
            }
            audit(db, user, "REFUND_RESULT", r.id, { status: current.status });
          },
          { writeHead() {}, end() {} },
        );
      });
      json(res, 202, r);
      return true;
    }
    return false;
  }
  return { route, reconcile, pending };
}
