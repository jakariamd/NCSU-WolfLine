"use strict";

const ROUTE_ALIASES = new Map([
  ["twenty", "20"],
  ["thirty", "30"],
  ["forty", "40"],
  ["forty one", "41"],
  ["forty two", "42"],
  ["forty three", "43"],
  ["fifty", "50"],
  ["fifty one", "51"],
  ["fifty two", "52"],
  ["sixty", "60"],
  ["red terror", "BSK"],
  ["basketball shuttle", "BSK"],
]);

class TransitService {
  constructor(client, { cacheTtlMs = Number(process.env.CACHE_TTL_MS) || 300000 } = {}) {
    this.client = client;
    this.cacheTtlMs = cacheTtlMs;
    this.cache = new Map();
  }

  async listRoutes() {
    const routes = await this.#cached("routes", () => this.client.getRoutes());
    return [...routes].sort(compareRoutes);
  }

  async findRoute(query) {
    if (!query) return null;
    const routes = await this.listRoutes();
    const normalized = normalize(query).replace(/^route\s+/, "");
    const alias = ROUTE_ALIASES.get(normalized) || normalized.replace(/\s+/g, "");

    return (
      routes.find(
        (route) =>
          normalize(route.shortName) === alias ||
          normalize(route.name) === normalized ||
          normalize(route.name).endsWith(` ${alias}`),
      ) || null
    );
  }

  async listStops(routeQuery) {
    const [stops, route] = await Promise.all([
      this.#cached("stops", () => this.client.getStops()),
      routeQuery ? this.findRoute(routeQuery) : Promise.resolve(null),
    ]);

    const filtered = route
      ? stops.filter((stop) => stopMatchesRoute(stop, route))
      : stops;

    return dedupeStops(filtered);
  }

  async findStop(query, routeQuery) {
    if (!query) return { stop: null, alternatives: [] };
    const [stops, route] = await Promise.all([
      this.#cached("stops", () => this.client.getStops()),
      routeQuery ? this.findRoute(routeQuery) : Promise.resolve(null),
    ]);

    const candidates = route
      ? stops.filter((stop) => stopMatchesRoute(stop, route))
      : stops;
    const ranked = rankStops(candidates, query);
    const best = ranked[0];

    if (!best || best.score < 0.42) {
      return {
        stop: null,
        alternatives: dedupeStops(ranked.slice(0, 3).map(({ stop }) => stop)),
      };
    }

    const samePhysicalStop = candidates.filter((stop) => stop.id === best.stop.id);
    const selected =
      (route &&
        samePhysicalStop.find((stop) => stopMatchesRoute(stop, route))) ||
      best.stop;

    return {
      stop: selected,
      alternatives: dedupeStops(
        ranked.slice(1, 4).map(({ stop }) => stop),
      ),
    };
  }

  async getArrivals({ stopQuery, routeQuery }) {
    const route = routeQuery ? await this.findRoute(routeQuery) : null;
    if (routeQuery && !route) {
      return { status: "route-not-found", route: null };
    }

    const match = await this.findStop(stopQuery, route?.shortName);
    if (!match.stop) {
      return {
        status: "stop-not-found",
        route,
        alternatives: match.alternatives,
      };
    }

    const arrivals = (await this.client.getArrivals(match.stop))
      .filter((arrival) => !arrival.outOfService)
      .filter((arrival) => !route || arrivalMatchesRoute(arrival, route));

    return {
      status: "ok",
      route,
      stop: match.stop,
      arrivals: sortArrivals(arrivals),
    };
  }

  async getRouteStatus(routeQuery) {
    const route = await this.findRoute(routeQuery);
    if (!route) return { status: "route-not-found" };

    const vehicles = await this.client.getVehicles();
    const active = vehicles.filter(
      (vehicle) =>
        !vehicle.outOfService &&
        (vehicle.routeId === route.passioRouteId ||
          normalize(vehicle.routeName).includes(normalize(route.shortName))),
    );

    return { status: "ok", route, activeVehicles: active };
  }

  async getAlerts() {
    return this.client.getAlerts();
  }

  async #cached(key, loader) {
    const existing = this.cache.get(key);
    if (existing && existing.expiresAt > Date.now()) return existing.value;

    const value = await loader();
    this.cache.set(key, {
      value,
      expiresAt: Date.now() + this.cacheTtlMs,
    });
    return value;
  }
}

function normalize(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function stopMatchesRoute(stop, route) {
  return (
    stop.routeId === route.passioRouteId ||
    stop.routeGroupId === route.groupId ||
    normalize(stop.routeShortName) === normalize(route.shortName) ||
    normalize(stop.routeName) === normalize(route.name)
  );
}

function arrivalMatchesRoute(arrival, route) {
  return (
    arrival.routeId === route.passioRouteId ||
    normalize(arrival.routeShortName) === normalize(route.shortName) ||
    normalize(arrival.routeName) === normalize(route.name)
  );
}

function dedupeStops(stops) {
  const seen = new Set();
  return stops.filter((stop) => {
    const key = `${stop.id}:${normalize(stop.name)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function rankStops(stops, query) {
  const target = normalize(query)
    .replace(/\b(bus stop|stop|station|near|at|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return stops
    .map((stop) => ({ stop, score: similarity(target, normalize(stop.name)) }))
    .sort((a, b) => b.score - a.score);
}

function similarity(target, candidate) {
  if (!target || !candidate) return 0;
  if (target === candidate) return 1;
  if (candidate.includes(target)) return 0.92;
  if (target.includes(candidate)) return 0.86;

  const targetTokens = new Set(target.split(" "));
  const candidateTokens = new Set(candidate.split(" "));
  const intersection = [...targetTokens].filter((token) =>
    candidateTokens.has(token),
  ).length;
  const union = new Set([...targetTokens, ...candidateTokens]).size;
  const tokenScore = union ? intersection / union : 0;
  const editScore =
    1 -
    levenshtein(target, candidate) /
      Math.max(target.length, candidate.length, 1);
  return tokenScore * 0.72 + editScore * 0.28;
}

function levenshtein(left, right) {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const current = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        previous + (left[i - 1] === right[j - 1] ? 0 : 1),
      );
      previous = current;
    }
  }
  return row[right.length];
}

function sortArrivals(arrivals) {
  return [...arrivals].sort((left, right) => {
    if (left.minutes === null && right.minutes === null) return 0;
    if (left.minutes === null) return 1;
    if (right.minutes === null) return -1;
    return left.minutes - right.minutes;
  });
}

function compareRoutes(left, right) {
  return left.shortName.localeCompare(right.shortName, "en", {
    numeric: true,
  });
}

module.exports = {
  TransitService,
  normalize,
  similarity,
  sortArrivals,
};
