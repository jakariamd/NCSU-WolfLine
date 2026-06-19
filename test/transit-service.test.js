"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  TransitService,
  similarity,
  sortArrivals,
} = require("../src/transit-service");

const routes = [
  {
    id: "150160",
    passioRouteId: "47773",
    groupId: "5639",
    name: "Route 42",
    shortName: "42",
  },
  {
    id: "154267",
    passioRouteId: "70572",
    groupId: "5643",
    name: "Route 41",
    shortName: "41",
  },
];

const stops = [
  {
    id: "150189",
    routeId: "47773",
    routeGroupId: "5639",
    routeName: "Route 42",
    routeShortName: "42",
    position: 5,
    name: "Hunt Library",
  },
  {
    id: "150190",
    routeId: "70572",
    routeGroupId: "5643",
    routeName: "Route 41",
    routeShortName: "41",
    position: 3,
    name: "Talley Student Union",
  },
];

test("findRoute supports spoken route numbers", async () => {
  const service = createService();
  assert.equal((await service.findRoute("forty one")).shortName, "41");
  assert.equal((await service.findRoute("route 42")).shortName, "42");
});

test("findStop tolerates partial spoken stop names", async () => {
  const service = createService();
  const result = await service.findStop("the hunt library stop", "42");
  assert.equal(result.stop.name, "Hunt Library");
});

test("getArrivals filters responses to the requested route", async () => {
  const service = createService();
  const result = await service.getArrivals({
    stopQuery: "Hunt Library",
    routeQuery: "42",
  });
  assert.equal(result.status, "ok");
  assert.equal(result.arrivals.length, 1);
  assert.equal(result.arrivals[0].routeShortName, "42");
});

test("similarity ranks matching names above unrelated names", () => {
  assert.ok(
    similarity("hunt library", "hunt library") >
      similarity("hunt library", "talley student union"),
  );
});

test("sortArrivals puts numeric ETAs first in ascending order", () => {
  const sorted = sortArrivals([
    { minutes: null, eta: "service starts at 7" },
    { minutes: 9, eta: "9 min" },
    { minutes: 2, eta: "2 min" },
  ]);
  assert.deepEqual(
    sorted.map((item) => item.minutes),
    [2, 9, null],
  );
});

function createService() {
  return new TransitService(
    {
      async getRoutes() {
        return routes;
      },
      async getStops() {
        return stops;
      },
      async getArrivals() {
        return [
          {
            routeId: "47773",
            routeShortName: "42",
            routeName: "Route 42",
            eta: "4 min",
            minutes: 4,
            outOfService: false,
          },
          {
            routeId: "70572",
            routeShortName: "41",
            routeName: "Route 41",
            eta: "8 min",
            minutes: 8,
            outOfService: false,
          },
        ];
      },
      async getVehicles() {
        return [];
      },
      async getAlerts() {
        return [];
      },
    },
    { cacheTtlMs: 60000 },
  );
}

