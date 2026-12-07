// Lịch sử trong SPA: lưu ngữ cảnh trang, không ghi URL thanh toán hoặc dữ liệu biểu mẫu.
let routeTrail = [],
  currentRoute = null;
function navigationRoute(target, options = {}) {
  return {
    page: target,
    movie: activeMovie,
    show: activeShow,
    bookingId: booking?.id,
    section: options.section || adminSection,
    desk: options.desk || staffSection,
    workspace: workspaceRole,
    userId: session?.user.id,
    scroll:
      document.querySelector(".work-content")?.scrollTop || window.scrollY,
  };
}
function routeKey(route) {
  const context =
    route.page === "admin"
      ? route.section
      : route.page === "checkin"
        ? route.desk
        : ["ticket", "payment"].includes(route.page)
          ? route.bookingId
          : ["seats", "snacks", "review"].includes(route.page)
            ? route.show
            : route.page === "movie"
              ? route.movie
              : "";
  return route.page + ":" + (context || "");
}
function resetNavigationHistory() {
  routeTrail = [];
  currentRoute = null;
}
function parentRoute() {
  const parents = {
    cinema: "home",
    movie: "home",
    seats: activeMovie ? "movie" : "home",
    snacks: "seats",
    review: "snacks",
    login: "home",
    register: "login",
    verify: session ? "settings" : "login",
    forgot: "login",
    bookings: "home",
    ticket: "bookings",
    payment: "bookings",
  };
  if (page === "admin")
    return {
      ...navigationRoute(adminSection === "dashboard" ? "home" : "admin"),
      section: "dashboard",
    };
  if (page === "checkin")
    return {
      ...navigationRoute(
        staffSection === "checkin"
          ? session?.user.role === "ADMIN"
            ? "admin"
            : "home"
          : "checkin",
      ),
      section: "dashboard",
      desk: "checkin",
    };
  if (page === "settings")
    return navigationRoute(
      workspaceRole === "ADMIN"
        ? "admin"
        : workspaceRole === "STAFF"
          ? "checkin"
          : "home",
    );
  return navigationRoute(parents[page] || "home");
}
function canReturnTo(route) {
  if (route.userId && route.userId !== session?.user.id) return false;
  if (
    ["settings", "bookings", "ticket", "payment", "verify"].includes(
      route.page,
    ) &&
    !session
  )
    return false;
  if (route.page === "admin" && session?.user.role !== "ADMIN") return false;
  if (
    route.page === "checkin" &&
    !["ADMIN", "STAFF"].includes(session?.user.role)
  )
    return false;
  if (["login", "register", "forgot"].includes(route.page) && session)
    return false;
  if (route.page === "verify" && session?.user.verified) return false;
  if (route.page === "movie" && !route.movie) return false;
  if (["seats", "snacks", "review"].includes(route.page) && !route.show)
    return false;
  return true;
}
async function goBack() {
  if (["seats", "snacks", "review"].includes(page)) saveDraft();
  let target;
  while (routeTrail.length) {
    const previous = routeTrail.pop();
    if (canReturnTo(previous)) {
      target = previous;
      break;
    }
  }
  target ||= parentRoute();
  const sameShow = activeShow === target.show;
  activeMovie = target.movie;
  activeShow = target.show;
  if (!sameShow) {
    selected.clear();
    seatData = null;
  }
  if (target.bookingId) booking = { id: target.bookingId };
  if (target.page === "admin") adminSection = target.section || "dashboard";
  if (target.page === "settings") workspaceRole = target.workspace;
  await navigate(target.page, {
    historyBack: true,
    skipSaveDraft: true,
    preserveSelection: true,
    desk: target.desk,
  });
  if (page === target.page)
    requestAnimationFrame(() => {
      const content = document.querySelector(".work-content");
      if (content) content.scrollTop = target.scroll || 0;
      else window.scrollTo(0, target.scroll || 0);
    });
}
async function navigate(p, options = {}) {
  if (!options.skipSaveDraft && ["seats", "snacks", "review"].includes(page))
    saveDraft();
  const next = navigationRoute(p, options);
  if (
    currentRoute &&
    routeKey(currentRoute) !== routeKey(next) &&
    !options.historyBack
  ) {
    currentRoute.scroll =
      document.querySelector(".work-content")?.scrollTop || window.scrollY;
    routeTrail.push(currentRoute);
    if (routeTrail.length > 40) routeTrail.shift();
  }
  currentRoute = next;
  window.releaseTicketAssets?.();
  window.stopTicketScanner?.();
  page = p;
  clearInterval(timer);
  clearInterval(window.seatPoll);
  clearInterval(window.holdClock);
  try {
    if (p === "home") return await home();
    if (p === "cinema") return cinemaPage();
    if (p === "movie") return await moviePage();
    if (p === "seats") return await seatPage(options.preserveSelection);
    if (p === "snacks") return await snackPage();
    if (p === "review") return await reviewPage();
    if (p === "login" || p === "register") return authPage(p);
    if (p === "verify") return await verifyPage();
    if (p === "forgot") return forgotPage();
    if (p === "settings") return settingsPage();
    if (p === "bookings") return await bookingsPage();
    if (p === "checkin") return await staffPage(options.desk);
    if (p === "ticket") return await ticketPage();
    if (p === "payment") return await paymentPage();
    if (p === "admin") return await adminPage();
  } catch (e) {
    toast(e);
    if (p !== "home") navigate("home");
  } finally {
    if (!options.historyBack && currentRoute === next)
      requestAnimationFrame(() => {
        if (currentRoute !== next) return;
        const content = document.querySelector(".work-content");
        if (content) content.scrollTop = 0;
        window.scrollTo(0, 0);
      });
  }
}
