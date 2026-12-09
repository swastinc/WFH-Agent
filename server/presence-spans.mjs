// Session-scoped Map in index.mjs is the in-memory observation database.
export function presenceSpans(records, timezone, now = Date.now()) {
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const today = day.format(now);
  let low = now - 48 * 3600000,
    high = now;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (day.format(mid) === today) high = mid;
    else low = mid;
  }
  const startOfDay = high;
  const points = records
    .map((r) => ({ ...r, time: Date.parse(r.observedAt) }))
    .filter((r) => Number.isFinite(r.time) && r.time <= now)
    .sort((a, b) => a.time - b.time);
  const result = {
    date: today,
    timezone,
    availableSeconds: 0,
    awaySeconds: 0,
    otherSeconds: 0,
    untrackedSeconds: 0,
    intervals: 0,
    firstObservedAt: null,
    lastObservedAt: null,
  };
  const current = points.filter((p) => p.time >= startOfDay);
  result.firstObservedAt = current[0]?.observedAt ?? null;
  result.lastObservedAt = current.at(-1)?.observedAt ?? null;
  const away = (value) => ["Away", "BeRightBack"].includes(value);
  const inactive = (value) =>
    away(value) ? "Away" : value === "Offline" ? "Offline" : null;
  result.awayCount = 0;
  result.currentInactiveSeconds = 0;
  result.currentInactiveStatus = inactive(current.at(-1)?.presence);
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1],
      next = points[i];
    if (
      next.time >= startOfDay &&
      next.time > prev.time &&
      next.time - prev.time <= 300000 &&
      prev.presence &&
      prev.presence !== "PresenceUnknown" &&
      !away(prev.presence) &&
      away(next.presence)
    )
      result.awayCount++;
  }
  if (result.currentInactiveStatus && now - current.at(-1).time <= 300000) {
    const last = points.at(-1);
    let start = last.time;
    for (let i = points.length - 2; i >= 0; i--) {
      if (
        inactive(points[i].presence) !== result.currentInactiveStatus ||
        points[i + 1].time - points[i].time > 300000
      )
        break;
      start = points[i].time;
    }
    result.currentInactiveSeconds = Math.max(
      0,
      (last.time - Math.max(start, startOfDay)) / 1000,
    );
  }
  for (let i = 1; i < points.length; i++) {
    const previous = points[i - 1],
      next = points[i];
    const seconds = Math.max(
      0,
      (next.time - Math.max(previous.time, startOfDay)) / 1000,
    );
    if (!seconds) continue;
    if (
      next.time - previous.time > 300000 ||
      !previous.presence ||
      previous.presence === "PresenceUnknown"
    ) {
      result.untrackedSeconds += seconds;
      continue;
    }
    result.intervals++;
    if (previous.presence === "Available") result.availableSeconds += seconds;
    else if (["Away", "BeRightBack"].includes(previous.presence))
      result.awaySeconds += seconds;
    else result.otherSeconds += seconds;
  }
  return result;
}
