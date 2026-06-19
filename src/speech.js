"use strict";

function routeLabel(route) {
  if (!route) return "that route";
  if (/^\d+$/.test(route.shortName)) return `Route ${route.shortName}`;
  return route.name || route.shortName;
}

function formatArrivals(result, limit = 3) {
  const label = result.route
    ? routeLabel(result.route)
    : "Wolfline";
  const usable = result.arrivals.filter(
    (arrival) => arrival.eta && arrival.eta !== "no vehicles",
  );

  if (!usable.length) {
    const serviceMessage = result.arrivals.find(
      (arrival) => arrival.eta && arrival.eta !== "no vehicles",
    )?.eta;
    return serviceMessage
      ? `${label} at ${result.stop.name}: ${serviceMessage}.`
      : `I couldn't find an upcoming ${label} bus at ${result.stop.name}. Service may not be running right now.`;
  }

  const phrases = usable.slice(0, limit).map((arrival) => {
    const arrivalRoute =
      arrival.routeShortName && !result.route
        ? `Route ${arrival.routeShortName} `
        : "";
    if (arrival.minutes === 0) return `${arrivalRoute}is arriving now`;
    if (arrival.minutes === 1) return `${arrivalRoute}arrives in 1 minute`;
    if (arrival.minutes !== null) {
      return `${arrivalRoute}arrives in ${arrival.minutes} minutes`;
    }
    return `${arrivalRoute}${arrival.eta}`;
  });

  return `At ${result.stop.name}, ${joinNatural(phrases)}.`;
}

function joinNatural(items) {
  if (items.length <= 1) return items[0] || "";
  if (items.length === 2) return `${items[0]}, and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items.at(-1)}`;
}

function truncateForSpeech(value, maxLength = 420) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength).replace(/\s+\S*$/, "")}.`;
}

module.exports = {
  formatArrivals,
  joinNatural,
  routeLabel,
  truncateForSpeech,
};
