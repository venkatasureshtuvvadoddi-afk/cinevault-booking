(() => {
  function toLocalISODate(dateObj) {
    const d = new Date(dateObj);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function addDays(baseDate, offsetDays) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + offsetDays);
    return d;
  }

  function parseISODateLocal(isoStr) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoStr || "").trim());
    if (!match) return null;
    const y = Number(match[1]);
    const m = Number(match[2]) - 1;
    const d = Number(match[3]);
    const dt = new Date(y, m, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m || dt.getDate() !== d) return null;
    return dt;
  }

  function getTodayISO() {
    return toLocalISODate(new Date());
  }

  function isPastDateISO(isoStr) {
    const parsed = parseISODateLocal(isoStr);
    if (!parsed) return true;
    const today = new Date();
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return parsed.getTime() < todayStart.getTime();
  }

  function formatDisplayDate(isoStr) {
    const parsed = parseISODateLocal(isoStr);
    if (!parsed) return isoStr || "";
    const todayISO = getTodayISO();
    const tomorrowISO = toLocalISODate(addDays(new Date(), 1));
    const dayAfterISO = toLocalISODate(addDays(new Date(), 2));

    const shortDate = parsed.toLocaleDateString("en-IN", {
      weekday: "short",
      day: "2-digit",
      month: "short",
    });

    if (isoStr === todayISO) return `Today (${shortDate})`;
    if (isoStr === tomorrowISO) return `Tomorrow (${shortDate})`;
    if (isoStr === dayAfterISO) return `Day After (${shortDate})`;
    return shortDate;
  }

  function getQuickDateOptions() {
    const now = new Date();
    const items = [
      { offset: 0, label: "Today" },
      { offset: 1, label: "Tomorrow" },
      { offset: 2, label: "Day After" },
    ];
    return items.map(({ offset, label }) => {
      const dt = addDays(now, offset);
      return {
        iso: toLocalISODate(dt),
        label,
        weekday: dt.toLocaleDateString("en-IN", { weekday: "short" }),
        dayNum: dt.toLocaleDateString("en-IN", { day: "2-digit" }),
        month: dt.toLocaleDateString("en-IN", { month: "short" }),
        fullLabel: dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }),
      };
    });
  }

  window.IMoviesDate = {
    toLocalISODate,
    parseISODateLocal,
    getTodayISO,
    isPastDateISO,
    formatDisplayDate,
    getQuickDateOptions,
  };
})();
