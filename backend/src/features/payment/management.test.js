import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { paymentManagement } from "./management.js";
import { passwordHash } from "../../security.js";
import { pipeHash, verifyGateway } from "./gateway.js";

test("refund only starts after committed intent, cannot repeat, and ambiguous failures never auto-retry", async () => {
  const password = crypto.randomBytes(20).toString("hex") + "Aa1!",
    admin = { id: "admin", role: "ADMIN", ...(await passwordHash(password)) };
  const create = async (failure = false) => {
    const booking = {
      id: "booking",
      status: "CONFIRMED",
      userId: "customer",
      startAt: new Date(Date.now() + 600000).toISOString(),
      total: 100000,
      stockCommitted: true,
      snackItems: [{ id: "combo", quantity: 1 }],
    };
    const db = {
        bookings: [booking],
        paymentAttempts: [
          {
            ref: "ref",
            bookingId: "booking",
            status: "SUCCESS",
            amount: 100000,
          },
        ],
        refunds: [],
        auditLogs: [],
        ticketChecks: [],
        concessions: [{ id: "combo", stock: 0 }],
      },
      tasks = [];
    let calls = 0;
    const ops = paymentManagement(
      db,
      () => {},
      { admin: () => admin, auth: () => ({ id: "customer" }) },
      { afterCommit: (fn) => tasks.push(fn), request: (fn) => fn() },
      {},
      () => ({ tickets: [] }),
      async () => {
        calls++;
        if (failure) throw Error("network");
        return {
          vnp_ResponseCode: "00",
          vnp_TransactionStatus: "00",
          vnp_TransactionNo: "123",
          vnp_TransactionType: "02",
        };
      },
    );
    const request = async (path, body) => {
      let response;
      await ops.route(
        { socket: { remoteAddress: "127.0.0.1" } },
        {},
        path,
        "POST",
        async () => body,
        (_res, status, data) => (response = { status, data }),
      );
      return response;
    };
    const created = await request("/api/admin/refunds", {
      bookingId: "booking",
      amount: 100000,
      reason: "Kiểm thử hoàn tiền",
    });
    assert.equal(created.status, 201);
    const id = created.data.id;
    assert.equal(
      (
        await request(`/api/admin/refunds/${id}/execute`, {
          confirmRefund: id,
          password,
        })
      ).status,
      202,
    );
    assert.equal(calls, 0);
    assert.equal(db.refunds[0].status, "SUBMITTING");
    assert.equal(tasks.length, 1);
    await assert.rejects(
      () =>
        request(`/api/admin/refunds/${id}/execute`, {
          confirmRefund: id,
          password,
        }),
      /không hoàn tiền lặp/,
    );
    await tasks[0]();
    assert.equal(calls, 1);
    assert.equal(db.refunds[0].status, failure ? "UNKNOWN" : "SUCCESS");
    assert.equal(booking.status, failure ? "CONFIRMED" : "REFUNDED");
    assert.equal(db.concessions[0].stock, failure ? 0 : 1);
    await assert.rejects(
      () =>
        request(`/api/admin/refunds/${id}/execute`, {
          confirmRefund: id,
          password,
        }),
      /không hoàn tiền lặp/,
    );
    assert.equal(calls, 1);
  };
  await create();
  await create(true);
});

test("gateway response checksum uses documented pipe sequence and rejects altered transaction data", () => {
  const secret = crypto.randomBytes(32).toString("hex"),
    fields = {
      vnp_ResponseId: "r",
      vnp_Command: "refund",
      vnp_ResponseCode: "00",
      vnp_Message: "OK",
      vnp_TmnCode: "TEST",
      vnp_TxnRef: "ref",
      vnp_Amount: "1000000",
      vnp_BankCode: "NCB",
      vnp_PayDate: "20261207120000",
      vnp_TransactionNo: "123",
      vnp_TransactionType: "02",
      vnp_TransactionStatus: "00",
      vnp_OrderInfo: "Refund",
    };
  fields.vnp_SecureHash = crypto
    .createHmac("sha512", secret)
    .update(
      "r|refund|00|OK|TEST|ref|1000000|NCB|20261207120000|123|02|00|Refund",
    )
    .digest("hex");
  assert.equal(
    verifyGateway(fields, "refund", {
      VNP_TMN_CODE: "TEST",
      VNP_HASH_SECRET: secret,
    }),
    true,
  );
  assert.equal(
    verifyGateway({ ...fields, vnp_Amount: "1" }, "refund", {
      VNP_TMN_CODE: "TEST",
      VNP_HASH_SECRET: secret,
    }),
    false,
  );
  assert.equal(
    verifyGateway({ ...fields, vnp_TxnRef: "other" }, "refund", {
      VNP_TMN_CODE: "TEST",
      VNP_HASH_SECRET: secret,
    }),
    false,
  );
  assert.equal(
    verifyGateway({ ...fields, vnp_SecureHash: "invalid" }, "refund", {
      VNP_TMN_CODE: "TEST",
      VNP_HASH_SECRET: secret,
    }),
    false,
  );
});
