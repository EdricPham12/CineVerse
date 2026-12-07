let staffSection = "checkin",
  staffRenderVersion = 0;
function staffNavigation() {
  return [
    { id: "checkin", label: "Kiểm vé", group: "Quầy phục vụ" },
    { id: "orders", label: "Tra cứu đơn & giao món", group: "Quầy phục vụ" },
    { id: "shows", label: "Suất chiếu & phòng", group: "Vận hành" },
    { id: "history", label: "Lịch sử của tôi", group: "Vận hành" },
  ];
}
async function staffPage(initialTab) {
  if (!["STAFF", "ADMIN"].includes(session?.user.role)) return navigate("home");
  if (initialTab) staffSection = initialTab;
  const tab = staffSection,
    version = ++staffRenderVersion,
    title = staffNavigation().find((n) => n.id === tab)?.label || "Kiểm vé";
  const current = () => version === staffRenderVersion && page === "checkin";
  workspaceLayout({
    role: "STAFF",
    title,
    active: tab,
    nav: staffNavigation(),
    content: `<div id="staff-content">${loadingState()}</div>`,
    onSelect: (id) => {
      staffSection = id;
      navigate("checkin");
    },
  });
  try {
    if (tab === "checkin") {
      $("#staff-content").innerHTML =
        `<section class="panel scanner-panel"><div class="section-inline"><div><h2>Quét mã vạch Code 128</h2><p class="muted">Dùng máy quét, camera hoặc nhập mã vé. Mỗi vé chỉ được xác nhận một lần.</p></div><span class="scanner-symbol">${icon("scan")}</span></div><form id="checkin-form" class="scanner-controls"><label class="field">Mã vé<input name="code" autocomplete="off" placeholder="Nhập hoặc quét mã TK-…" required autofocus></label><button class="primary">${icon("check")} Xác nhận vé</button><button type="button" class="outline" id="camera-start">${icon("camera")} Bật camera</button><button type="button" class="ghost" id="camera-stop" disabled>${icon("close")} Tắt camera</button></form><div class="camera-well" id="camera-well" hidden><div class="camera-label"><i></i>Camera đang hoạt động · Đưa mã vé vào khung hình</div><video id="scan-video" playsinline muted hidden></video></div><div id="checkin-result" role="status">${emptyState("Sẵn sàng kiểm vé", "Vé được nhận từ 60 phút trước suất chiếu đến 30 phút sau khi phim kết thúc.", "scan")}</div></section>`;
      let busy = false,
        last = "",
        lastAt = 0;
      const check = async (code) => {
        if (busy) return;
        busy = true;
        const button = $("#checkin-form button");
        button.disabled = true;
        try {
          const r = await api("/staff/check-in", {
            method: "POST",
            body: JSON.stringify({ code }),
          });
          if (!current()) return;
          $("#checkin-result").innerHTML =
            `<article class="check-result check-success"><span class="check-result-icon">${icon("check")}</span><div><h3>Vé hợp lệ · Đã xác nhận vào rạp</h3><p>Mã vé đã được đánh dấu sử dụng.</p><dl class="check-facts"><div><dt>Phim</dt><dd>${esc(r.movie)}</dd></div><div><dt>Suất chiếu</dt><dd>${date(r.showtime)}</dd></div><div><dt>Phòng</dt><dd>${esc(r.room || "Chưa cập nhật")}</dd></div><div><dt>Ghế</dt><dd>${esc(r.seat)}</dd></div></dl>${copyId(r.code)}</div></article>`;
          $("#checkin-form").reset();
        } catch (e) {
          if (current())
            $("#checkin-result").innerHTML =
              `<article class="check-result check-error"><span class="check-result-icon">${icon("alert")}</span><div><h3>${e.message.includes("đã được sử dụng") ? "Vé đã sử dụng" : e.message.includes("hết hạn") ? "Vé đã hết hạn" : e.message.includes("60 phút") ? "Ngoài khung giờ kiểm vé" : e.message.includes("hoàn tiền") ? "Đơn đang chờ đối soát" : e.message.includes("Không tìm thấy") ? "Mã vé không hợp lệ hoặc ngoài phạm vi" : "Không thể xác nhận vé"}</h3><p>${esc(e.message)}</p></div></article>`;
        } finally {
          busy = false;
          if (button.isConnected) button.disabled = false;
        }
      };
      $("#checkin-form").onsubmit = (e) => {
        e.preventDefault();
        check(new FormData(e.target).get("code"));
      };
      const stop = () => {
        window.stopTicketScanner?.();
        $("#camera-well").hidden = true;
        $("#camera-start").disabled = false;
        $("#camera-stop").disabled = true;
      };
      $("#camera-start").onclick = async () => {
        $("#camera-start").disabled = true;
        $("#camera-stop").disabled = false;
        $("#camera-well").hidden = false;
        try {
          await startTicketScanner($("#scan-video"), (code) => {
            if (code === last && Date.now() - lastAt < 3000) return;
            last = code;
            lastAt = Date.now();
            check(code);
          });
        } catch (e) {
          if (current()) {
            stop();
            $("#checkin-result").innerHTML = uiError(e.message);
          }
        }
      };
      $("#camera-stop").onclick = stop;
      return;
    }
    if (tab === "orders") {
      $("#staff-content").innerHTML =
        `<form id="staff-search-form" class="admin-toolbar search-toolbar"><label class="field">Tra cứu đơn<input id="staff-search" type="search" placeholder="Mã đơn, mã vé, email hoặc điện thoại"></label><button class="primary" id="staff-find">${icon("search")} Tra cứu</button></form><p class="muted">Mặc định hiển thị đơn có suất chiếu hôm nay trong phạm vi phụ trách.</p><div id="staff-orders"></div>`;
      let requestVersion = 0;
      const load = async () => {
        const request = ++requestVersion;
        $("#staff-orders").innerHTML = loadingState();
        try {
          const rows = await api(
            "/staff/orders?q=" + encodeURIComponent($("#staff-search").value),
          );
          if (!current() || request !== requestVersion) return;
          $("#staff-orders").innerHTML = rows.length
            ? rows
                .map(
                  (b, i) =>
                    `<article class="panel staff-order"><div class="staff-order-head"><img class="order-poster" src="${esc(b.movie.poster || "/assets/poster-fallback.svg")}" alt=""><div><h2>${esc(b.movie.title)}</h2>${copyId(b.id)}<p>${date(b.startAt)} · ${esc(b.room)}<br>Ghế ${b.seatIds.map(esc).join(", ")}</p></div><div class="order-badges">${badge(b.status, stateLabel(b.status, "orders"))}${b.snackItems?.length ? badge(b.snacksDeliveredAt ? "SUCCESS" : "PENDING", b.snacksDeliveredAt ? "Đã giao món" : "Chưa giao món") : ""}</div></div><section class="staff-food"><h3>${icon("food")} Bắp nước</h3>${b.snackItems?.length ? snackSummary(b.snackItems) : '<p class="muted">Đơn không kèm bắp nước.</p>'}</section><footer class="staff-order-footer"><span class="muted">${b.snacksDeliveredAt ? "Đã giao lúc " + date(b.snacksDeliveredAt) : b.snackItems?.length ? "Kiểm tra đủ món trước khi xác nhận giao." : "Không cần giao món."}</span>${b.status === "CONFIRMED" && b.snackItems?.length && !b.snacksDeliveredAt ? `<button class="primary" data-deliver="${i}">${icon("check")} Xác nhận giao bắp nước</button>` : ""}</footer></article>`,
                )
                .join("")
            : emptyState(
                "Chưa tìm thấy đơn phù hợp",
                "Kiểm tra mã đơn, thông tin khách hoặc phạm vi rạp được giao.",
                "receipt",
              );
          document.querySelectorAll("[data-deliver]").forEach(
            (button) =>
              (button.onclick = async () => {
                if (!confirm("Xác nhận đã giao đủ bắp nước cho khách?")) return;
                button.disabled = true;
                try {
                  await api(
                    `/staff/orders/${rows[button.dataset.deliver].id}/deliver-snacks`,
                    { method: "POST", body: "{}" },
                  );
                  if (current()) {
                    toast("Đã xác nhận giao bắp nước");
                    await load();
                  }
                } catch (e) {
                  toast(e);
                  if (button.isConnected) button.disabled = false;
                }
              }),
          );
        } catch (e) {
          if (current()) $("#staff-orders").innerHTML = uiError(e.message);
        }
      };
      $("#staff-search-form").onsubmit = (e) => {
        e.preventDefault();
        load();
      };
      await load();
      return;
    }
    const history = tab === "history",
      rows = await api(history ? "/staff/history" : "/staff/showtimes");
    if (!current()) return;
    rows.sort((a, b) =>
      history
        ? Date.parse(b.usedAt) - Date.parse(a.usedAt)
        : Date.parse(a.startAt) - Date.parse(b.startAt),
    );
    const options = (key) =>
      [...new Set(rows.map((r) => r[key]).filter(Boolean))]
        .map((v) => `<option value="${esc(v)}">${esc(v)}</option>`)
        .join("");
    $("#staff-content").innerHTML =
      `<form class="admin-toolbar staff-filters" id="staff-list-filter">${history ? '<label>Tìm lịch sử<input id="staff-list-search" type="search" placeholder="Mã vé, phim hoặc ghế"></label>' : ""}<label>Ngày<input id="staff-list-date" type="date"></label><label>Phim<select id="staff-list-movie"><option value="">Tất cả phim</option>${options("movie")}</select></label>${history ? "" : `<label>Phòng<select id="staff-list-room"><option value="">Tất cả phòng</option>${options("room")}</select></label>`}<button class="outline">${icon("filter")} Lọc</button><button type="reset" class="ghost">Đặt lại</button></form><div id="staff-list"></div>`;
    let number = 1;
    const render = () => {
      const query = fold($("#staff-list-search")?.value),
        day = $("#staff-list-date").value,
        movie = $("#staff-list-movie").value,
        room = $("#staff-list-room")?.value;
      const filtered = rows.filter(
          (r) =>
            (!day ||
              new Date(history ? r.usedAt : r.startAt).toLocaleDateString(
                "en-CA",
                { timeZone: "Asia/Ho_Chi_Minh" },
              ) === day) &&
            (!movie || r.movie === movie) &&
            (!room || r.room === room) &&
            (!query ||
              fold([r.code, r.movie, r.seat, r.room].join(" ")).includes(
                query,
              )),
        ),
        size = 15;
      number = Math.min(number, Math.max(1, Math.ceil(filtered.length / size)));
      const slice = filtered.slice((number - 1) * size, number * size);
      $("#staff-list").innerHTML =
        (slice.length
          ? `<div class="table-scroll"><table class="data-table"><thead><tr>${(history ? ["Thời gian", "Mã vé", "Phim", "Phòng · Ghế", "Kết quả"] : ["Phim", "Phòng", "Suất chiếu", "Trạng thái"]).map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${slice.map((r) => (history ? `<tr><td>${date(r.usedAt)}</td><td>${copyId(r.code)}</td><td>${esc(r.movie || "Chưa cập nhật")}</td><td>${esc(r.room || "—")} · ${esc(r.seat || "—")}</td><td>${badge("SUCCESS", "Đã kiểm vé")}</td></tr>` : `<tr><td><strong>${esc(r.movie || "Chưa cập nhật")}</strong></td><td>${esc(r.room)}</td><td>${date(r.startAt)}</td><td>${badge(r.active === false ? "CANCELLED" : Date.parse(r.startAt) < Date.now() ? "EXPIRED" : "ACTIVE", r.active === false ? "Đã ngừng" : Date.parse(r.startAt) < Date.now() ? "Đã bắt đầu" : "Sắp chiếu")}</td></tr>`)).join("")}</tbody></table></div>`
          : emptyState(
              history
                ? "Chưa có lịch sử kiểm vé"
                : "Chưa có suất chiếu phù hợp",
              history
                ? "Vé bạn kiểm thành công sẽ xuất hiện tại đây."
                : "Thử đổi ngày, phim hoặc phòng chiếu.",
              history ? "history" : "calendar",
            )) + pagination(filtered.length, number, size, "staff");
      document.querySelectorAll("[data-staff-page]").forEach(
        (b) =>
          (b.onclick = () => {
            number = Number(b.dataset.staffPage);
            render();
          }),
      );
    };
    $("#staff-list-filter").onsubmit = (e) => {
      e.preventDefault();
      number = 1;
      render();
    };
    $("#staff-list-filter").onreset = () =>
      setTimeout(() => {
        number = 1;
        render();
      }, 0);
    render();
  } catch (e) {
    if (current()) $("#staff-content").innerHTML = uiError(e.message);
  }
}
async function startTicketScanner(video, onCode) {
  window.stopTicketScanner?.();
  if (!navigator.mediaDevices?.getUserMedia)
    throw new Error(
      "Camera cần HTTPS hoặc localhost và trình duyệt hỗ trợ camera",
    );
  video.hidden = false;
  let stream,
    interval,
    controls,
    reader,
    stopped = false;
  window.stopTicketScanner = () => {
    stopped = true;
    clearInterval(interval);
    controls?.stop();
    reader?.reset?.();
    stream?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    video.hidden = true;
  };
  try {
    if ("BarcodeDetector" in window) {
      const supported = await BarcodeDetector.getSupportedFormats();
      if (supported.includes("qr_code") && supported.includes("code_128")) {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();
        const detector = new BarcodeDetector({
          formats: ["qr_code", "code_128"],
        });
        let reading = false;
        interval = setInterval(async () => {
          if (reading || stopped) return;
          reading = true;
          try {
            const codes = await detector.detect(video);
            if (codes[0]) onCode(codes[0].rawValue);
          } catch {
          } finally {
            reading = false;
          }
        }, 350);
        return;
      }
    }
    if (!window.ZXingBrowser)
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "/vendor/zxing-browser.js";
        script.onload = resolve;
        script.onerror = () =>
          reject(new Error("Không tải được bộ đọc mã vạch"));
        document.head.append(script);
      });
    reader = new ZXingBrowser.BrowserMultiFormatReader();
    controls = await reader.decodeFromVideoDevice(
      undefined,
      video,
      (result) => {
        if (result && !stopped) onCode(result.getText());
      },
    );
    if (stopped) controls.stop();
  } catch (e) {
    window.stopTicketScanner();
    throw new Error(
      e.name === "NotAllowedError"
        ? "Bạn chưa cấp quyền camera. Có thể dùng máy quét hoặc nhập mã thủ công."
        : e.message || "Không mở được camera",
    );
  }
}
