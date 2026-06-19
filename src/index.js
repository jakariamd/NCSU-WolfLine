"use strict";

const Alexa = require("ask-sdk-core");
const { PassioClient, PassioError } = require("./passio-client");
const { TransitService } = require("./transit-service");
const {
  formatArrivals,
  joinNatural,
  routeLabel,
  truncateForSpeech,
} = require("./speech");

const transit = new TransitService(new PassioClient());

const LaunchRequestHandler = {
  canHandle(handlerInput) {
    return Alexa.getRequestType(handlerInput.requestEnvelope) === "LaunchRequest";
  },
  handle(handlerInput) {
    const speech =
      "Welcome to Wolfline Bus. Ask when Route 41 arrives at Hunt Library, ask for active routes, or ask about service alerts. What would you like to know?";
    return handlerInput.responseBuilder
      .speak(speech)
      .reprompt("Try saying, when is Route 41 at Hunt Library?")
      .getResponse();
  },
};

const NextBusIntentHandler = {
  canHandle(handlerInput) {
    return (
      Alexa.getRequestType(handlerInput.requestEnvelope) === "IntentRequest" &&
      Alexa.getIntentName(handlerInput.requestEnvelope) === "NextBusIntent"
    );
  },
  async handle(handlerInput) {
    const route = getSlotValue(handlerInput, "route");
    const stop = getSlotValue(handlerInput, "stop");

    if (!stop) {
      return askFor(
        handlerInput,
        "Which Wolfline stop are you using?",
        "Tell me a stop, such as Hunt Library.",
      );
    }

    const result = await transit.getArrivals({
      stopQuery: stop,
      routeQuery: route,
    });

    if (result.status === "route-not-found") {
      return askFor(
        handlerInput,
        `I couldn't find Route ${route}. Which Wolfline route did you mean?`,
        "You can say a route number, such as 41 or 52.",
      );
    }

    if (result.status === "stop-not-found") {
      const alternatives = result.alternatives || [];
      const suggestion = alternatives.length
        ? ` I found ${joinNatural(alternatives.map((item) => item.name))}.`
        : "";
      return askFor(
        handlerInput,
        `I couldn't match the stop ${stop}.${suggestion} Which stop did you mean?`,
        "Please say the Wolfline stop name again.",
      );
    }

    return handlerInput.responseBuilder
      .speak(formatArrivals(result))
      .withSimpleCard(
        `${result.stop.name} arrivals`,
        buildArrivalCard(result),
      )
      .getResponse();
  },
};

const RoutesIntentHandler = {
  canHandle(handlerInput) {
    return isIntent(handlerInput, "RoutesIntent");
  },
  async handle(handlerInput) {
    const routes = await transit.listRoutes();
    const names = routes.map(routeLabel);
    const speech = names.length
      ? `The currently listed Wolfline routes are ${joinNatural(names)}.`
      : "I couldn't retrieve the Wolfline route list right now.";
    return handlerInput.responseBuilder
      .speak(speech)
      .withSimpleCard("Wolfline routes", names.join("\n"))
      .getResponse();
  },
};

const StopsForRouteIntentHandler = {
  canHandle(handlerInput) {
    return isIntent(handlerInput, "StopsForRouteIntent");
  },
  async handle(handlerInput) {
    const routeQuery = getSlotValue(handlerInput, "route");
    if (!routeQuery) {
      return askFor(
        handlerInput,
        "Which route do you want stops for?",
        "Say a route number, such as 43.",
      );
    }

    const route = await transit.findRoute(routeQuery);
    if (!route) {
      return askFor(
        handlerInput,
        `I couldn't find Route ${routeQuery}. Which route did you mean?`,
        "Say a current Wolfline route number.",
      );
    }

    const stops = await transit.listStops(route.shortName);
    const firstStops = stops.slice(0, 8).map((stop) => stop.name);
    const remainder =
      stops.length > firstStops.length
        ? `, and ${stops.length - firstStops.length} more`
        : "";
    const speech = `${routeLabel(route)} serves ${joinNatural(firstStops)}${remainder}.`;

    return handlerInput.responseBuilder
      .speak(speech)
      .withSimpleCard(
        `${routeLabel(route)} stops`,
        stops.map((stop) => stop.name).join("\n"),
      )
      .getResponse();
  },
};

const RouteStatusIntentHandler = {
  canHandle(handlerInput) {
    return isIntent(handlerInput, "RouteStatusIntent");
  },
  async handle(handlerInput) {
    const routeQuery = getSlotValue(handlerInput, "route");
    if (!routeQuery) {
      return askFor(
        handlerInput,
        "Which route should I check?",
        "Say a route number, such as 20.",
      );
    }

    const result = await transit.getRouteStatus(routeQuery);
    if (result.status === "route-not-found") {
      return handlerInput.responseBuilder
        .speak(`I couldn't find Route ${routeQuery} in the current route list.`)
        .getResponse();
    }

    const count = result.activeVehicles.length;
    const speech =
      count === 0
        ? `I don't see an active bus on ${routeLabel(result.route)} right now.`
        : `I see ${count} active ${count === 1 ? "bus" : "buses"} on ${routeLabel(result.route)} right now.`;
    return handlerInput.responseBuilder.speak(speech).getResponse();
  },
};

const AlertsIntentHandler = {
  canHandle(handlerInput) {
    return isIntent(handlerInput, "AlertsIntent");
  },
  async handle(handlerInput) {
    const alerts = await transit.getAlerts();
    if (!alerts.length) {
      return handlerInput.responseBuilder
        .speak("There are no current Wolfline service alerts.")
        .getResponse();
    }

    const spoken = alerts.slice(0, 3).map((alert) =>
      truncateForSpeech(
        alert.description
          ? `${alert.title}. ${alert.description}`
          : alert.title,
        260,
      ),
    );
    return handlerInput.responseBuilder
      .speak(`There ${alerts.length === 1 ? "is" : "are"} ${alerts.length} current ${alerts.length === 1 ? "alert" : "alerts"}. ${spoken.join(" ")}`)
      .withSimpleCard(
        "Wolfline service alerts",
        alerts
          .map((alert) => `${alert.title}\n${alert.description}`.trim())
          .join("\n\n"),
      )
      .getResponse();
  },
};

const HelpIntentHandler = {
  canHandle(handlerInput) {
    return isIntent(handlerInput, "AMAZON.HelpIntent");
  },
  handle(handlerInput) {
    return askFor(
      handlerInput,
      "You can ask, when is Route 41 at Hunt Library, list Wolfline routes, list stops for Route 43, or tell me the service alerts. What would you like to try?",
      "Try saying, when is Route 41 at Hunt Library?",
    );
  },
};

const CancelAndStopIntentHandler = {
  canHandle(handlerInput) {
    return (
      isIntent(handlerInput, "AMAZON.CancelIntent") ||
      isIntent(handlerInput, "AMAZON.StopIntent")
    );
  },
  handle(handlerInput) {
    return handlerInput.responseBuilder
      .speak("Goodbye, and travel safely.")
      .getResponse();
  },
};

const FallbackIntentHandler = {
  canHandle(handlerInput) {
    return isIntent(handlerInput, "AMAZON.FallbackIntent");
  },
  handle(handlerInput) {
    return askFor(
      handlerInput,
      "I can help with Wolfline arrivals, routes, stops, active buses, and service alerts. Try asking when Route 41 arrives at Hunt Library.",
      "What Wolfline information do you need?",
    );
  },
};

const SessionEndedRequestHandler = {
  canHandle(handlerInput) {
    return (
      Alexa.getRequestType(handlerInput.requestEnvelope) ===
      "SessionEndedRequest"
    );
  },
  handle(handlerInput) {
    return handlerInput.responseBuilder.getResponse();
  },
};

const ErrorHandler = {
  canHandle() {
    return true;
  },
  handle(handlerInput, error) {
    console.error("Skill request failed", {
      name: error.name,
      message: error.message,
      stack: error.stack,
    });
    const speech =
      error instanceof PassioError
        ? "The live Wolfline service isn't responding right now. Please try again in a moment."
        : "Sorry, I had trouble answering that. Please try again.";
    return handlerInput.responseBuilder
      .speak(speech)
      .reprompt("You can ask for a Wolfline arrival, route, stop, or alert.")
      .getResponse();
  },
};

function getSlotValue(handlerInput, name) {
  return Alexa.getSlotValue(handlerInput.requestEnvelope, name)?.trim() || null;
}

function isIntent(handlerInput, name) {
  return (
    Alexa.getRequestType(handlerInput.requestEnvelope) === "IntentRequest" &&
    Alexa.getIntentName(handlerInput.requestEnvelope) === name
  );
}

function askFor(handlerInput, speech, reprompt) {
  return handlerInput.responseBuilder
    .speak(speech)
    .reprompt(reprompt)
    .getResponse();
}

function buildArrivalCard(result) {
  const lines = result.arrivals
    .filter((arrival) => arrival.eta)
    .slice(0, 5)
    .map((arrival) => {
      const route = arrival.routeShortName
        ? `Route ${arrival.routeShortName}: `
        : "";
      return `${route}${arrival.eta}`;
    });
  return lines.length
    ? lines.join("\n")
    : "No upcoming arrivals were found.";
}

const skillBuilder = Alexa.SkillBuilders.custom()
  .addRequestHandlers(
    LaunchRequestHandler,
    NextBusIntentHandler,
    RoutesIntentHandler,
    StopsForRouteIntentHandler,
    RouteStatusIntentHandler,
    AlertsIntentHandler,
    HelpIntentHandler,
    CancelAndStopIntentHandler,
    FallbackIntentHandler,
    SessionEndedRequestHandler,
  )
  .addErrorHandlers(ErrorHandler);

if (process.env.ALEXA_SKILL_ID) {
  skillBuilder.withSkillId(process.env.ALEXA_SKILL_ID);
}

exports.handler = skillBuilder.lambda();
