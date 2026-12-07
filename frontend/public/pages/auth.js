const passwordField = (name, label, autocomplete = "new-password") =>
  `<label class="field">${label}<span class="password-input"><input name="${name}" type="password" autocomplete="${autocomplete}" minlength="${autocomplete === "current-password" ? 1 : 10}" maxlength="128" required><button type="button" class="ghost" data-toggle="${name}" aria-label="Hiện mật khẩu" aria-pressed="false">Hiện</button></span></label>`;
function accountForm(form, submit) {
  form.querySelectorAll("[data-toggle]").forEach(
    (button) =>
      (button.onclick = () => {
        const input = form.elements[button.dataset.toggle],
          visible = input.type === "password";
        input.type = visible ? "text" : "password";
        button.textContent = visible ? "Ẩn" : "Hiện";
        button.setAttribute("aria-pressed", String(visible));
      }),
  );
  const password = form.elements.password,
    confirm = form.elements.confirmPassword;
  if (password && password.autocomplete === "new-password") {
    password.parentElement.insertAdjacentHTML(
      "afterend",
      '<small class="password-strength" aria-live="polite"></small>',
    );
    password.oninput = () => {
      const value = password.value,
        score = [
          value.length >= 10,
          /[a-z]/.test(value),
          /[A-Z]/.test(value),
          /\d/.test(value),
          /[^a-zA-Z0-9]/.test(value),
        ].filter(Boolean).length;
      form.querySelector(".password-strength").textContent =
        `Độ mạnh: ${score >= 4 ? "Mạnh" : score >= 3 ? "Vừa" : "Yếu"} · Cần 10–128 ký tự, chữ và số/ký hiệu`;
      password.setCustomValidity(
        value.length >= 10 && /[a-zA-Z]/.test(value) && /[^a-zA-Z]/.test(value)
          ? ""
          : "Mật khẩu cần ít nhất 10 ký tự, gồm chữ và số hoặc ký hiệu",
      );
      confirm?.setCustomValidity(
        confirm.value && confirm.value !== value
          ? "Mật khẩu xác nhận không khớp"
          : "",
      );
    };
  }
  if (confirm)
    confirm.oninput = () =>
      confirm.setCustomValidity(
        confirm.value === password.value ? "" : "Mật khẩu xác nhận không khớp",
      );
  form.onsubmit = async (e) => {
    e.preventDefault();
    const button = form.querySelector('button[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    let notice = form.querySelector('[role="alert"]');
    if (!notice) {
      notice = document.createElement("p");
      notice.setAttribute("role", "alert");
      form.append(notice);
    }
    notice.textContent = "";
    try {
      await submit(Object.fromEntries(new FormData(form)));
    } catch (error) {
      notice.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}
function saveSession(value) {
  session = {
    user: value.user,
    ...(value.message ? { message: value.message } : {}),
    ...(value.expiresAt
      ? {
          expiresAt: value.expiresAt,
          resendAt: value.resendAt,
          serverTime: value.serverTime,
        }
      : {}),
  };
  sessionStorage.setItem("cinema-session", JSON.stringify(session));
}
async function continueBooking() {
  const bookingId = sessionStorage.getItem("cinema-return-booking");
  if (bookingId) {
    sessionStorage.removeItem("cinema-return-booking");
    booking = { id: bookingId };
    return navigate("ticket");
  }
  const movieId = sessionStorage.getItem("cinema-return-movie");
  if (movieId) {
    sessionStorage.removeItem("cinema-return-movie");
    activeMovie = movieId;
    return navigate("movie");
  }
  if (await restoreBooking())
    return navigate("seats", { preserveSelection: true });
  navigate(
    session?.user.role === "ADMIN"
      ? "admin"
      : session?.user.role === "STAFF"
        ? "checkin"
        : "home",
  );
}
function authPage(kind) {
  const login = kind === "login";
  layout(
    `<section class="panel form"><div class="eyebrow">Tài khoản CineVerse</div><h1>${login ? "Chào mừng trở lại" : "Tạo tài khoản"}</h1><form id="authform">${login ? "" : '<label class="field">Họ tên<input name="name" autocomplete="name" minlength="2" maxlength="80" required></label><label class="field">Số điện thoại<input name="phone" type="tel" autocomplete="tel" pattern="(0[35789][0-9]{8}|\\+84[35789][0-9]{8})" placeholder="0901234567" required></label>'}<label class="field">Email<input name="email" type="email" autocomplete="email" maxlength="254" required></label>${passwordField("password", "Mật khẩu", login ? "current-password" : "new-password")}${login ? "" : passwordField("confirmPassword", "Xác nhận mật khẩu")}<button type="submit" class="primary full">${login ? "Đăng nhập" : "Đăng ký"}</button></form><button class="ghost" id="switch">${login ? "Tạo tài khoản mới" : "Đã có tài khoản? Đăng nhập"}</button>${login ? '<button class="ghost" id="forgot">Quên mật khẩu?</button>' : ""}</section>`,
  );
  $("#switch").onclick = () => navigate(login ? "register" : "login");
  $("#forgot")?.addEventListener("click", () => navigate("forgot"));
  accountForm($("#authform"), async (values) => {
    const response = await api("/auth/" + kind, {
      method: "POST",
      body: JSON.stringify(values),
    });
    saveSession(response);
    if (response.emailDeliveryPending) toast(response.message);
    if (session.user.verified) await continueBooking();
    else navigate("verify");
  });
}
function otpClock(resend, expiry, serverTime, attemptsRemaining = 5) {
  const offset = Number.isFinite(serverTime) ? serverTime - Date.now() : 0;
  const tick = () => {
    if (!$("#otp-clock")) return;
    const now = Date.now() + offset,
      remaining = Math.max(0, Math.ceil((Number(expiry) - now) / 1000));
    $("#otp-clock").textContent = !expiry
      ? "Chưa có mã OTP còn hiệu lực. Hãy chọn Gửi mã OTP."
      : attemptsRemaining === 0
        ? "Đã hết lượt nhập mã. Hãy gửi lại OTP."
        : remaining
          ? `Mã còn ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")} · Còn ${attemptsRemaining} lần thử`
          : "Mã đã hết hạn. Hãy gửi lại OTP.";
    const wait = Math.max(0, Math.ceil((Number(resend) - now) / 1000)),
      button = $("#resend");
    button.disabled = wait > 0 || button.dataset.sending === "true";
    button.textContent =
      button.dataset.sending === "true"
        ? "Đang gửi Gmail..."
        : wait
          ? `Gửi lại sau ${wait}s`
          : expiry
            ? "Gửi lại mã"
            : "Gửi mã OTP";
    const verify = $('#verifyform button[type="submit"]');
    if (verify)
      verify.disabled =
        !remaining ||
        attemptsRemaining === 0 ||
        verify.dataset.verifying === "true";
  };
  clearInterval(timer);
  tick();
  timer = setInterval(tick, 1000);
}
async function verifyPage() {
  if (!session) return navigate("login");
  layout(
    `<section class="panel form"><div class="eyebrow">Bảo vệ tài khoản</div><h1>Xác minh email</h1><p>Email: ${esc(session.user.email)}. Kiểm tra Hộp thư đến và Thư rác. Tối đa 5 lần nhập sai.</p><p id="otp-delivery" role="alert">${esc(session.message || "")}</p><p id="otp-clock" aria-live="polite">Đang kiểm tra trạng thái OTP...</p><form id="verifyform"><label class="field">Mã OTP<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label><button type="submit" class="primary full" disabled>Xác minh</button></form><button class="ghost" id="resend" disabled>Gửi mã OTP</button></section>`,
  );
  const sync = async () => {
    const state = await api("/auth/otp-status");
    if (page !== "verify") return;
    if (state.verified) {
      session.user.verified = true;
      saveSession({ user: session.user });
      return continueBooking();
    }
    otpClock(
      state.resendAt,
      state.expiresAt,
      state.serverTime,
      state.attemptsRemaining,
    );
  };
  try {
    await sync();
  } catch (e) {
    if (page === "verify") $("#otp-delivery").textContent = e.message;
    return;
  }
  if (page !== "verify") return;
  accountForm($("#verifyform"), async (values) => {
    const button = $('#verifyform button[type="submit"]');
    button.dataset.verifying = "true";
    try {
      const result = await api("/auth/verify-otp", {
        method: "POST",
        body: JSON.stringify(values),
      });
      saveSession(result);
      toast("Đã xác minh email");
      await continueBooking();
    } catch (e) {
      await sync();
      throw e;
    } finally {
      button.dataset.verifying = "false";
    }
  });
  $("#resend").onclick = async () => {
    const button = $("#resend");
    button.disabled = true;
    button.dataset.sending = "true";
    button.textContent = "Đang gửi Gmail...";
    $("#otp-delivery").textContent = "";
    try {
      const result = await api("/auth/send-otp", {
        method: "POST",
        body: "{}",
      });
      if (result.emailSent !== true)
        throw new Error(result.message || "Gmail chưa xác nhận tiếp nhận OTP.");
      saveSession({ ...result, user: session.user });
      await sync();
      $("#otp-delivery").textContent =
        "Gmail đã tiếp nhận thư OTP. Vui lòng kiểm tra Hộp thư đến hoặc Thư rác.";
    } catch (e) {
      $("#otp-delivery").textContent = e.message;
      try {
        await sync();
      } catch {}
    } finally {
      button.dataset.sending = "false";
      try {
        await sync();
      } catch {
        button.disabled = false;
        button.textContent = "Thử gửi lại OTP";
      }
    }
  };
}
function forgotPage() {
  const recovery = JSON.parse(
    sessionStorage.getItem("cinema-recovery") || "null",
  );
  layout(
    `<section class="panel form"><div class="eyebrow">Khôi phục tài khoản</div><h1>Quên mật khẩu</h1><form id="forgot-form"><label class="field">Email<input name="email" type="email" value="${esc(recovery?.email || "")}" required></label><button type="submit" class="primary full">Gửi Gmail OTP</button></form><section id="reset-area" ${recovery ? "" : "hidden"}><p id="otp-clock"></p><button class="ghost" id="resend">Gửi lại mã</button><form id="reset-form"><label class="field">Mã OTP<input name="code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label>${passwordField("password", "Mật khẩu mới")}${passwordField("confirmPassword", "Xác nhận mật khẩu mới")}<button type="submit" class="primary full">Khôi phục mật khẩu</button></form></section><button class="ghost" data-page="login">Quay lại đăng nhập</button></section>`,
  );
  const send = async (values) => {
    const response = await api("/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify(values),
    });
    const state = {
      email: values.email,
      expiresAt: response.expiresAt || null,
      resendAt: response.resendAt || null,
      clockOffset: response.serverTime ? response.serverTime - Date.now() : 0,
    };
    sessionStorage.setItem("cinema-recovery", JSON.stringify(state));
    $("#reset-area").hidden = false;
    otpClock(state.resendAt, state.expiresAt, Date.now() + state.clockOffset);
    toast(response.message);
  };
  accountForm($("#forgot-form"), send);
  if (recovery)
    otpClock(
      recovery.resendAt,
      recovery.expiresAt,
      Date.now() + (recovery.clockOffset || 0),
    );
  $("#resend").onclick = async () => {
    const button = $("#resend");
    if (button.dataset.sending === "true") return;
    button.dataset.sending = "true";
    button.disabled = true;
    button.textContent = "Đang gửi Gmail...";
    try {
      await send({ email: $("#forgot-form").elements.email.value });
    } catch (e) {
      toast(e);
    } finally {
      button.dataset.sending = "false";
      button.disabled = false;
    }
  };
  accountForm($("#reset-form"), async (values) => {
    const saved = JSON.parse(
      sessionStorage.getItem("cinema-recovery") || "null",
    );
    await api("/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ ...values, email: saved?.email }),
    });
    sessionStorage.removeItem("cinema-recovery");
    sessionStorage.removeItem("cinema-session");
    session = null;
    toast("Đã đổi mật khẩu. Hãy đăng nhập lại.");
    navigate("login");
  });
}
async function settingsPage() {
  if (!session) return navigate("login");
  const user = await api("/me");
  saveSession({ user });
  layout(
    `<h1 class="page-title">Hồ sơ cá nhân</h1><div class="admin-grid"><section class="panel"><img class="avatar" id="avatar-preview" src="${esc(user.avatar || "/assets/poster-fallback.svg")}" alt="Ảnh đại diện"><form id="profile"><label class="field">Ảnh đại diện<input id="avatar" type="file" accept="image/png,image/jpeg,image/webp"></label><label class="field">Họ tên<input name="name" value="${esc(user.name)}" minlength="2" maxlength="80" required></label><p>${esc(user.email)} · ${user.verified ? "Đã xác minh" : "Chưa xác minh"}</p><label class="field">Điện thoại<input name="phone" type="tel" value="${esc(user.phone)}" required></label><label class="field">Ngày sinh<input name="birthday" type="date" value="${esc(user.birthday)}" max="${new Date().toISOString().slice(0, 10)}"></label><label class="field">Địa chỉ<input name="address" maxlength="250" value="${esc(user.address)}"></label><button type="submit" class="primary">Lưu hồ sơ</button></form>${user.verified ? "" : '<button class="ghost" data-page="verify">Xác minh email</button>'}</section><section class="panel"><h2>Đổi mật khẩu</h2><form id="password">${passwordField("oldPassword", "Mật khẩu hiện tại", "current-password")}${passwordField("password", "Mật khẩu mới")}${passwordField("confirmPassword", "Xác nhận mật khẩu mới")}<button type="submit" class="primary">Đổi mật khẩu</button></form></section></div><section class="panel" style="margin-top:24px"><h2>Thông báo phim</h2><div id="notifications"></div></section>`,
  );
  let avatar = user.avatar;
  $("#avatar").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > 22000
    ) {
      toast("Chọn ảnh PNG/JPEG/WebP tối đa 22 KB");
      e.target.value = "";
      return;
    }
    avatar = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    $("#avatar-preview").src = avatar;
  };
  for (const id of ["profile", "password"])
    accountForm($("#" + id), async (values) => {
      const updated = await api("/me", {
        method: "PATCH",
        body: JSON.stringify({
          ...values,
          ...(id === "profile" ? { avatar } : {}),
        }),
      });
      saveSession({ user: updated });
      toast("Đã cập nhật");
      navigate("settings");
    });
  const notices = await api("/notifications");
  $("#notifications").innerHTML = notices.length
    ? notices
        .map(
          (n) =>
            `<p>${esc(movies.find((m) => m.id === n.movieId)?.title || "Phim")} · ${n.status === "READY" ? "Đã mở lịch chiếu" : "Đang chờ lịch chiếu"}</p>`,
        )
        .join("")
    : '<p class="muted">Chưa có đăng ký thông báo.</p>';
}
