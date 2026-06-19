"use strict";

const DEFAULT_BASE_URL = "https://passiogo.com";
const DEFAULT_SYSTEM_ID = "3827";

class PassioError extends Error {
  constructor(message, options = {}) {
    super(message, options);
    this.name = "PassioError";
  }
}

class PassioClient {
  constructor({
    baseUrl = process.env.PASSIO_BASE_URL || DEFAULT_BASE_URL,
    systemId = process.env.PASSIO_SYSTEM_ID || DEFAULT_SYSTEM_ID,
    fetchImpl = globalThis.fetch,
    timeoutMs = 4500,
  } = {}) {
    if (!fetchImpl) {
      throw new Error("A fetch implementation is required.");
    }

    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.systemId = String(systemId);
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  async getRoutes() {
    const data = await this.#post("/mapGetData.php?getRoutes=1", {
      systemSelected0: this.systemId,
      amount: 1,
    });
    const routes = Array.isArray(data) ? data : data.all || [];

    return routes
      .filter((route) => route && route.outdated !== "1")
      .map((route) => ({
        id: String(route.id || ""),
        passioRouteId: String(route.myid || route.id || ""),
        groupId: String(route.groupId || ""),
        name: route.name || `Route ${route.shortName || ""}`.trim(),
        shortName: String(route.shortName || "").trim(),
        color: route.groupColor || "#CC0000",
        serviceTime: route.serviceTime || route.serviceTimeShort || null,
      }));
  }

  async getStops() {
    const data = await this.#post("/mapGetData.php?getStops=2", {
      s0: this.systemId,
      sA: 1,
    });

    return Object.values(data.stops || {}).map((stop) => ({
      id: String(stop.stopId || stop.id || ""),
      routeId: String(stop.routeId || ""),
      routeGroupId: String(stop.routeGroupId || ""),
      routeName: stop.routeName || "",
      routeShortName: String(stop.routeShortname || ""),
      position: Number.parseInt(stop.position, 10) || 0,
      name: stop.name || "Unknown stop",
      latitude: Number(stop.latitude),
      longitude: Number(stop.longitude),
    }));
  }

  async getVehicles() {
    const data = await this.#post("/mapGetData.php?getBuses=2", {
      s0: this.systemId,
      sA: 1,
    });

    return Object.entries(data.buses || {})
      .filter(([id]) => id !== "-1")
      .flatMap(([, records]) => (Array.isArray(records) ? records : []))
      .filter(Boolean)
      .map((vehicle) => ({
        id: String(vehicle.busId || ""),
        name: vehicle.busName || "Wolfline bus",
        routeId: String(vehicle.routeId || ""),
        routeName: vehicle.route || "",
        latitude: Number(vehicle.latitude),
        longitude: Number(vehicle.longitude),
        outOfService:
          vehicle.outOfService === true || vehicle.outOfService === "1",
        updatedAt: vehicle.created || null,
      }));
  }

  async getAlerts() {
    const data = await this.#post("/goServices.php?getAlertMessages=1", {
      systemSelected0: this.systemId,
      amount: 1,
      routesAmount: 0,
    });

    return (data.msgs || [])
      .filter((alert) => alert && alert.archive !== "1")
      .map((alert) => ({
        id: String(alert.id || ""),
        routeId: String(alert.routeId || ""),
        title: alert.gtfsAlertHeaderText || alert.name || "Wolfline alert",
        description: stripHtml(
          alert.gtfsAlertDescriptionText || alert.html || "",
        ),
        important: alert.important === "1" || alert.important === true,
      }));
  }

  async getArrivals(stop) {
    const params = new URLSearchParams({
      eta: "3",
      stopIds: stop.id,
      userId: this.systemId,
    });

    if (stop.routeId) params.set("routeId", stop.routeId);
    if (stop.position > 0) params.set("position", String(stop.position));

    const data = await this.#get(`/mapGetData.php?${params.toString()}`);
    const entries = Object.values(data.ETAs || {}).flat();

    return entries.map((arrival) => ({
      routeId: String(arrival.routeId || stop.routeId || ""),
      routeShortName:
        arrival.theStop?.shortName || stop.routeShortName || "",
      routeName: arrival.theStop?.routeName || stop.routeName || "",
      eta: String(arrival.eta || "").trim(),
      minutes: parseEtaMinutes(arrival.etaR, arrival.eta),
      busName: arrival.busName || "",
      outOfService:
        arrival.outOfService === true || arrival.outOfService === "1",
      isRealtime: arrival.solid === false || arrival.solid === 0,
      scheduleTimes: Array.isArray(arrival.scheduleTimes)
        ? arrival.scheduleTimes
        : [],
    }));
  }

  async #post(path, body) {
    return this.#request(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async #get(path) {
    return this.#request(path, { method: "GET" });
  }

  async #request(path, init) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetch(`${this.baseUrl}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          accept: "application/json",
          "user-agent": "NCSU-Wolfline-Alexa-Skill/1.0",
          ...(init.headers || {}),
        },
      });

      if (!response.ok) {
        throw new PassioError(`Passio returned HTTP ${response.status}.`);
      }

      const data = await response.json();
      if (data?.error) {
        throw new PassioError(`Passio returned an error: ${data.error}`);
      }
      return data;
    } catch (error) {
      if (error.name === "AbortError") {
        throw new PassioError("The Wolfline service timed out.", {
          cause: error,
        });
      }
      if (error instanceof PassioError) throw error;
      throw new PassioError("The Wolfline service is unavailable.", {
        cause: error,
      });
    } finally {
      clearTimeout(timer);
    }
  }
}

function parseEtaMinutes(etaR, etaText) {
  const compactEta = String(etaR ?? "").trim();
  if (/^\d+$/.test(compactEta)) {
    return Number.parseInt(compactEta, 10);
  }

  const text = String(etaText ?? "").toLowerCase();
  if (/\b(arriving|due|now)\b/.test(text)) return 0;

  const minuteMatch = text.match(/(\d+)\s*(?:min|mins|minute|minutes)\b/);
  return minuteMatch ? Number.parseInt(minuteMatch[1], 10) : null;
}

function stripHtml(value) {
  return String(value)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "and")
    .replace(/\s+/g, " ")
    .trim();
}

module.exports = {
  PassioClient,
  PassioError,
  parseEtaMinutes,
  stripHtml,
};
