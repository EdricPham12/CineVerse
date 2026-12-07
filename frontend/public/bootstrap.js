(async () => {
  try {
    const user = await api("/me");
    saveSession({ ...session, user });
  } catch {
    session = null;
    sessionStorage.removeItem("cinema-session");
  }
  const callback = new URLSearchParams(location.search);
  if (callback.has("payment")) {
    history.replaceState(null, "", "/");
    if (callback.get("booking")) {
      booking = { id: callback.get("booking") };
      if (!session) {
        sessionStorage.setItem("cinema-return-booking", booking.id);
        return navigate("login");
      }
      return navigate("payment");
    }
    toast("Không xác minh được kết quả thanh toán");
    return navigate("bookings");
  }
  if (await restoreBooking()) navigate("seats", { preserveSelection: true });
  else
    navigate(
      session?.user.role === "ADMIN"
        ? "admin"
        : session?.user.role === "STAFF"
          ? "checkin"
          : "home",
    );
})();
