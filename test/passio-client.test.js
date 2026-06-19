"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  PassioClient,
  parseEtaMinutes,
  stripHtml,
} = require("../src/passio-client");

test("parseEtaMinutes handles numeric and textual predictions", () => {
  assert.equal(parseEtaMinutes("6", "6 min"), 6);
  assert.equal(parseEtaMinutes(null, "arrives in 12 minutes"), 12);
  assert.equal(parseEtaMinutes(null, "Route service starts at 7:00 AM"), null);
  assert.equal(parseEtaMinutes(null, "arriving now"), 0);
  assert.equal(parseEtaMinutes(null, "no vehicles"), null);
});

test("stripHtml creates speech-safe alert text", () => {
  assert.equal(
    stripHtml("<b>Delay</b><br>Use A &amp; B."),
    "Delay Use A and B.",
  );
});

test("getStops maps the route-specific stop record", async () => {
  const client = new PassioClient({
    fetchImpl: async () => response({
      stops: {
        ID150189: {
          stopId: "150189",
          routeId: "59220",
          position: "10",
          name: "Hunt Library",
          latitude: 35.7,
          longitude: -78.6,
          routeShortname: "43",
        },
      },
    }),
  });

  const result = await client.getStops();
  assert.deepEqual(result[0], {
    id: "150189",
    routeId: "59220",
    routeGroupId: "",
    routeName: "",
    routeShortName: "43",
    position: 10,
    name: "Hunt Library",
    latitude: 35.7,
    longitude: -78.6,
  });
});

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return data;
    },
  };
}
