import fs from "node:fs";
import crypto from "node:crypto";
import PDFDocument from "pdfkit";
import bwipjs from "bwip-js";
import nodemailer from "nodemailer";
import { error } from "../../security.js";

export const ticketCode = (booking, seat) =>
  `${booking.ticketCodePrefix || `TK-${booking.id.slice(0, 8).toUpperCase()}`}-${seat}`;
export async function ticketPdf(db, b) {
  const font = [
    process.env.TICKET_FONT,
    "C:/Windows/Fonts/arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  ].find((p) => p && fs.existsSync(p));
  if (!font)
    throw error(
      503,
      "Máy chủ cần font Unicode: cấu hình TICKET_FONT trỏ tới font TTF hỗ trợ tiếng Việt",
    );
  const doc = new PDFDocument({ size: "A4", margin: 40, autoFirstPage: false }),
    chunks = [];
  const output = new Promise((resolve, reject) => {
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  const movie = db.movies.find((m) => m.id === b.movieId),
    show = db.showtimes.find((s) => s.id === b.showtimeId),
    room = db.rooms.find((r) => r.id === show?.roomId),
    cinema = db.cinemas.find((c) => c.id === room?.cinemaId);
  for (const seat of b.seatIds) {
    const code = ticketCode(b, seat),
      barcode = await bwipjs.toBuffer({
        bcid: "code128",
        text: code,
        scale: 3,
        height: 16,
        paddingwidth: 12,
        paddingheight: 8,
        backgroundcolor: "FFFFFF",
      });
    doc
      .addPage()
      .font(font)
      .rect(0, 0, 595, 96)
      .fill("#101725")
      .fillColor("#e8bd78")
      .fontSize(26)
      .text("CineVerse", 40, 30)
      .fontSize(11)
      .text("VÉ ĐIỆN TỬ / E-TICKET", 320, 40);
    doc
      .fillColor("#121b2a")
      .fontSize(23)
      .text(movie?.title || "Phim", 40, 125, {
        width: 515,
        height: 65,
        ellipsis: true,
      });
    doc
      .fontSize(11)
      .fillColor("#687386")
      .text(
        `${movie?.genre || ""} · ${movie?.rating || ""} · ${movie?.duration || ""} phút`,
        40,
        200,
        { width: 515, height: 28, ellipsis: true },
      );
    const facts = [
      ["RẠP", cinema?.name || "CineVerse"],
      ["PHÒNG", b.room],
      [
        "SUẤT CHIẾU",
        new Date(b.startAt).toLocaleString("vi-VN", {
          timeZone: "Asia/Ho_Chi_Minh",
        }),
      ],
      ["GHẾ", seat],
      [
        "NGƯỜI ĐẶT",
        b.customer?.name || db.users.find((u) => u.id === b.userId)?.name || "",
      ],
      ["MÃ ĐƠN", b.id],
      ["THANH TOÁN VNPay", `${b.total.toLocaleString("vi-VN")} ₫`],
      ["ĐÃ HOÀN", `${(b.refundedAmount || 0).toLocaleString("vi-VN")} ₫`],
    ];
    facts.forEach(([label, value], index) => {
      const x = index % 2 ? 310 : 40,
        y = 245 + Math.floor(index / 2) * 60;
      doc
        .fillColor("#687386")
        .fontSize(9)
        .text(label, x, y, { width: 240, height: 12 })
        .fillColor("#121b2a")
        .fontSize(12)
        .text(String(value), x, y + 18, {
          width: 240,
          height: 30,
          ellipsis: true,
        });
    });
    doc
      .fontSize(10)
      .text(
        `Bắp nước: ${(b.snackItems || []).map((s) => `${s.name} ×${s.quantity}`).join(", ") || "Không thêm món"}`,
        40,
        495,
        { width: 515, height: 28, ellipsis: true },
      );
    if (b.voucher && b.discount > 0)
      doc.text(
        `Voucher: ${b.voucher} · Giảm ${b.discount.toLocaleString("vi-VN")} ₫`,
        40,
        532,
        { width: 515, height: 18, ellipsis: true },
      );
    doc.image(barcode, 65, 565, { fit: [465, 80], align: "center" });
    doc
      .fontSize(10)
      .text(code, 40, 662, { width: 515, align: "center" })
      .fillColor("#687386")
      .text(
        "Xuất trình mã vạch tại quầy trước giờ chiếu. Mỗi mã chỉ sử dụng một lần.",
        40,
        730,
        { width: 515, align: "center" },
      );
  }
  doc.end();
  return output;
}
export function ticketService(db, persist, accounts, store) {
  const get = (req, id) => {
    const u = accounts.auth(req),
      b = db.bookings.find((b) => b.id === id && b.userId === u.id);
    if (!b) throw error(404, "Không tìm thấy đơn của bạn");
    return b;
  };
  const queue = (b, kind, key) => {
    const old = db.mailOutbox.find(
      (m) => m.bookingId === b.id && m.kind === kind && m.requestKey === key,
    );
    if (old) return old;
    const recent = db.mailOutbox.find(
      (m) =>
        m.bookingId === b.id &&
        m.kind === kind &&
        Date.parse(m.createdAt) > Date.now() - 60000,
    );
    if (recent) throw error(429, "Vui lòng đợi 60 giây trước khi gửi lại vé");
    const mail = {
      id: crypto.randomUUID(),
      bookingId: b.id,
      kind,
      requestKey: key,
      status: "PENDING",
      attempts: 0,
      createdAt: new Date().toISOString(),
    };
    db.mailOutbox.push(mail);
    persist();
    return mail;
  };
  async function route(req, res, p, method, read, json) {
    const match = p.match(/^\/api\/bookings\/([^/]+)\/(pdf|email)$/);
    if (!match) return false;
    const b = get(req, match[1]);
    if (b.status !== "CONFIRMED")
      throw error(409, "Chỉ tải hoặc gửi vé đã thanh toán, chưa hoàn toàn bộ");
    if (method === "GET" && match[2] === "pdf") {
      const bytes = await ticketPdf(db, b);
      res.writeHead(200, {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="CineVerse-${b.id}.pdf"`,
        "Cache-Control": "no-store",
      });
      res.end(bytes);
      return true;
    }
    if (method === "POST" && match[2] === "email") {
      if (
        !process.env.GMAIL_USER ||
        process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "").length !== 16
      )
        throw error(
          503,
          "Chưa thể gửi vé: Gmail App Password phải có đúng 16 ký tự do Google cấp. Vui lòng liên hệ quản trị viên.",
        );
      const key = String(req.headers["idempotency-key"] || "");
      if (!/^[\w-]{8,80}$/.test(key))
        throw error(400, "Thiếu khóa yêu cầu gửi vé hợp lệ");
      const mail = queue(b, "TICKET", key);
      json(res, 202, {
        message:
          "Đã xếp hàng gửi vé. Trạng thái gửi sẽ được cập nhật sau khi Gmail chấp nhận.",
        status: mail.status,
        id: mail.id,
      });
      return true;
    }
    throw error(405, "Phương thức không hợp lệ");
  }
  async function deliver() {
    if (process.env.EMAIL_TEST_MODE === "1" || process.env.NODE_ENV === "test")
      return;
    const now = Date.now(),
      mail = db.mailOutbox.find(
        (m) =>
          (m.status === "PENDING" &&
            (!m.nextAttemptAt || m.nextAttemptAt <= now)) ||
          (m.status === "SENDING" && m.leaseUntil <= now),
      );
    if (!mail) return;
    const b = db.bookings.find((b) => b.id === mail.bookingId);
    if (!b || b.status !== "CONFIRMED") {
      mail.status = "FAILED";
      mail.error = "Đơn không còn đủ điều kiện phát hành vé";
      persist();
      return;
    }
    mail.status = "SENDING";
    mail.leaseUntil = now + 300000;
    mail.workerToken = crypto.randomUUID();
    persist();
    const snapshot = structuredClone({
        movies: db.movies,
        showtimes: db.showtimes,
        rooms: db.rooms,
        cinemas: db.cinemas,
        users: db.users
          .filter((u) => u.id === b.userId)
          .map((u) => ({ id: u.id, name: u.name, email: u.email })),
      }),
      order = structuredClone(b),
      job = structuredClone(mail);
    // Send SMTP/PDF after committing the lease, without holding the application's PostgreSQL lock.
    store.afterCommit(async () => {
      const transport = nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 587,
        secure: false,
        requireTLS: true,
        connectionTimeout: 10000,
        socketTimeout: 15000,
        auth: {
          user: process.env.GMAIL_USER,
          pass: process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, ""),
        },
      });
      let success = false;
      let failure = "Gmail chưa xác nhận gửi vé. Vui lòng thử lại sau.";
      let temporary = false;
      try {
        if (
          !process.env.GMAIL_USER ||
          process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "").length !== 16
        )
          throw Object.assign(new Error("SMTP chưa được cấu hình"), {
            code: "SMTP_CONFIG",
          });
        const pdf = await ticketPdf(snapshot, order);
        const result = await transport.sendMail({
          from: `CineVerse <${process.env.GMAIL_USER}>`,
          to: order.customer?.email || snapshot.users[0]?.email,
          subject:
            job.kind === "PAYMENT"
              ? "CineVerse · Xác nhận thanh toán và vé điện tử"
              : "CineVerse · Vé điện tử của bạn",
          text: `Đơn ${order.id} đã thanh toán ${order.total.toLocaleString("vi-VN")} ₫. Phim: ${snapshot.movies.find((m) => m.id === order.movieId)?.title || ""}. Vé PDF đính kèm. Xuất trình mã vạch tại quầy trước giờ chiếu. Mỗi mã chỉ được sử dụng một lần.`,
          attachments: [
            {
              filename: `CineVerse-${order.id}.pdf`,
              content: pdf,
              contentType: "application/pdf",
            },
          ],
        });
        success =
          !!result.accepted?.some(
            (email) =>
              String(email).toLowerCase() ===
              (order.customer?.email || snapshot.users[0]?.email).toLowerCase(),
          ) && !result.rejected?.length;
        if (!success)
          failure =
            "Gmail từ chối địa chỉ nhận vé. Vui lòng kiểm tra email tài khoản.";
      } catch (e) {
        temporary = ["EDNS", "ECONNECTION", "ETIMEDOUT", "ESOCKET"].includes(
          e.code,
        );
        failure =
          e.code === "SMTP_CONFIG" || ["EAUTH", "EENVELOPE"].includes(e.code)
            ? "Gmail từ chối cấu hình gửi thư. Vui lòng liên hệ quản trị viên."
            : ["EDNS", "ECONNECTION", "ETIMEDOUT", "ESOCKET"].includes(e.code)
              ? "Không kết nối được Gmail SMTP. Vui lòng thử lại sau."
              : "Không tạo hoặc gửi được PDF vé. Vui lòng liên hệ quản trị viên.";
      } finally {
        transport.close();
      }
      await store.request(
        () => {
          const current = db.mailOutbox.find((m) => m.id === job.id);
          if (!current || current.workerToken !== job.workerToken) return;
          if (success) {
            current.status = "SENT";
            current.sentAt = new Date().toISOString();
            delete current.error;
          } else {
            current.attempts++;
            current.status = temporary ? "PENDING" : "FAILED";
            current.nextAttemptAt = temporary
              ? Date.now() +
                Math.min(900000, 30000 * 2 ** Math.min(current.attempts - 1, 5))
              : null;
            current.error = temporary
              ? `${failure} Hệ thống sẽ tự thử lại.`
              : failure;
          }
          delete current.workerToken;
          delete current.leaseUntil;
          persist();
        },
        { writeHead() {}, end() {} },
      );
    });
  }
  return { route, deliver };
}
