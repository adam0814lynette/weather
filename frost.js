/* Planning estimate, not a calibrated probability or an official NWS frost forecast. */
const FrostForecast = (() => {
  function gridValue(layer, time) {
    for (const entry of layer?.values || []) {
      const [start, duration] = entry.validTime.split("/");
      const begin = Date.parse(start);
      const parts = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(duration);
      const end = parts ? begin + ((+parts[1] || 0) * 86400 + (+parts[2] || 0) * 3600 + (+parts[3] || 0) * 60 + (+parts[4] || 0)) * 1000 : Date.parse(duration);
      if (time >= begin && time < end && Number.isFinite(entry.value)) return entry.value;
    }
    return null;
  }

  function celsius(value, unit) {
    if (!Number.isFinite(value)) return null;
    if (/degF|^F$/.test(unit || "")) return (value - 32) * 5 / 9;
    if (/degC|^C$/.test(unit || "")) return value;
    return null;
  }

  function assessHour(period, grid, time) {
    const temperature = celsius(period.temperature, period.temperatureUnit);
    const dewLayer = grid?.dewpoint;
    const gridDew = celsius(gridValue(dewLayer, time), dewLayer?.uom);
    let dew = gridDew ?? celsius(period.dewpoint?.value, period.dewpoint?.unitCode);
    const humidity = period.relativeHumidity?.value;
    if (dew == null && temperature != null && Number.isFinite(humidity) && humidity > 0 && humidity <= 100) {
      const gamma = Math.log(humidity / 100) + 17.625 * temperature / (243.04 + temperature);
      dew = 243.04 * gamma / (17.625 - gamma);
    }
    const cloud = gridValue(grid?.skyCover, time);
    const speeds = String(period.windSpeed || "").match(/\d+(?:\.\d+)?/g);
    const wind = /calm/i.test(period.windSpeed || "") ? 0 : /mph/i.test(period.windSpeed || "") && speeds ? Math.max(...speeds.map(Number)) : null;
    if (temperature == null || dew == null || cloud == null || wind == null) return null;
    // Exposed glass can radiate heat to clear skies. This deliberately simple
    // cooling allowance (0–3°C) weakens as cloud cover or wind increases.
    const cooling = 3 * (1 - Math.max(0, Math.min(100, cloud)) / 100) * Math.max(0, 1 - wind / 12);
    const surface = temperature - cooling;
    // Convert vapor pressure at the dew point to a frost point over ice.
    const vaporLog = 17.625 * dew / (243.04 + dew);
    const frostPoint = dew < 0 ? 272.62 * vaporLog / (22.46 - vaporLog) : dew;
    const moistureGap = surface - frostPoint;
    const level = surface <= 0 && moistureGap <= .5 ? "high"
      : surface <= 1.5 && moistureGap <= 2 ? "moderate" : "low";
    return { level, temperature, cloud, wind, time, end: Date.parse(period.endTime), surface };
  }

  function estimate(periods, grid, start, end, now = Date.now()) {
    const relevant = periods.filter(p => Date.parse(p.endTime) > Math.max(start, now) && Date.parse(p.startTime) < end);
    const hours = relevant.map(p => assessHour(p, grid, Math.max(Date.parse(p.startTime), start, now)));
    const valid = hours.filter(Boolean);
    const icing = relevant.filter(p => /freezing rain|freezing drizzle|ice pellets|sleet/i.test(`${p.shortForecast || ""} ${p.detailedForecast || ""}`));
    const order = { low: 0, moderate: 1, high: 2 };
    const peak = valid.reduce((best, h) => !best || order[h.level] > order[best.level] ? h : best, null);
    let coveredUntil = Math.max(start, now);
    for (const hour of valid) {
      if (hour.time > coveredUntil + 60000) break;
      coveredUntil = Math.max(coveredUntil, hour.end);
    }
    const complete = valid.length === relevant.length && coveredUntil >= end;
    const level = !peak || (!complete && peak.level === "low") ? "unavailable" : peak.level;
    // Describe the first contiguous elevated-risk window, rather than bridging
    // separated hours with a reassuring-looking single continuous interval.
    const first = valid.find(h => h.level !== "low");
    let windowEnd = first?.end;
    if (first) for (const hour of valid.filter(h => h.time > first.time)) {
      if (hour.level === "low" || hour.time > windowEnd) break;
      windowEnd = hour.end;
    }
    return { level, peak, complete, icing: icing.length > 0,
      window: first ? [first.time, Math.min(windowEnd, end)] : null,
      low: valid.length ? Math.min(...valid.map(h => h.temperature)) * 9 / 5 + 32 : null };
  }
  return { gridValue, assessHour, estimate };
})();
if (typeof module !== "undefined") module.exports = FrostForecast;
