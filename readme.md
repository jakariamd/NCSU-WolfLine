# NCSU Wolfline Alexa Skill

Wolfline Bus is a custom Alexa skill for NC State riders. It retrieves the current Wolfline route and stop catalog, live arrival predictions, active-bus status, and service alerts from the public Passio GO service used by NC State Transportation.

The initial description has been expanded into these voice features:

- Next arrivals for a named stop, with an optional route number
- Current Wolfline route list
- Stops served by a route
- Active-bus count for a route
- Current service alerts
- Clear handling for closed service, unknown routes or stops, upstream outages, and unsupported requests

No Alexa location permission is requested. For this version, “location” means the Wolfline stop name spoken by the rider. This avoids collecting precise user location and gives better arrival results than a postal address.

## Example requests

- “Alexa, ask Wolfline Bus when Route 41 arrives at Hunt Library.”
- “Alexa, ask Wolfline Bus for arrivals at Talley Student Union.”
- “Alexa, ask Wolfline Bus what routes are running.”
- “Alexa, ask Wolfline Bus what stops are on Route 43.”
- “Alexa, ask Wolfline Bus for service alerts.”

## Architecture

Alexa sends custom-skill requests to an AWS Lambda function in `us-east-1`. The Lambda handler maps intents to a transit service, which resolves spoken route and stop names and calls Passio GO system `3827` for current data.

Key files:

- `src/index.js` — Alexa request handlers and responses
- `src/passio-client.js` — Passio GO HTTP client
- `src/transit-service.js` — route/stop matching, caching, and filtering
- `skill-package/interactionModels/custom/en-US.json` — English interaction model
- `template.yaml` — AWS SAM Lambda deployment
- `docs/store-listing.md` — prepared Alexa Skill Store copy
- `public/` — privacy policy and terms templates

## Prerequisites

- Amazon Developer account
- AWS account
- AWS CLI configured
- AWS SAM CLI
- Node.js 24 for local parity with Lambda

## Install and test

```bash
npm install
npm test
npm run check
```

Optional live API check:

```bash
node -e "const {PassioClient}=require('./src/passio-client'); new PassioClient().getRoutes().then(console.log)"
```

## Deploy the Lambda function

Alexa custom-skill Lambda endpoints for North America should be deployed in `us-east-1`.

```bash
cp samconfig.toml.example samconfig.toml
sam build
sam deploy --guided
```

For the first deployment, leave `AlexaSkillId` empty. Copy the `WolflineSkillFunctionArn` stack output.

## Create the Alexa skill

1. Open the [Alexa Developer Console](https://developer.amazon.com/alexa/console/ask).
2. Select **Create Skill**.
3. Name it **Wolfline Bus**.
4. Choose **English (US)**, **Custom**, and **Provision your own** backend resources.
5. Under **JSON Editor**, paste `skill-package/interactionModels/custom/en-US.json`, save, and build the model.
6. Under **Endpoint**, select **AWS Lambda ARN**, choose the North America region, and paste the deployed Lambda ARN.
7. Copy the Alexa Skill ID from the console.
8. Deploy again with the skill ID:

```bash
sam deploy --parameter-overrides AlexaSkillId=amzn1.ask.skill.REPLACE_ME
```

Binding the Lambda permission and SDK validation to the skill ID prevents other Alexa skills from invoking the function.

## Test

Use the Alexa simulator’s **Development** stage and test:

1. “open wolfline bus”
2. “when is Route 43 at Hunt Library”
3. “what routes are running”
4. “what stops are on Route 42”
5. “service alerts”
6. Help, stop, cancel, an unknown route, and an unknown stop

Live results depend on the current service period. Testing outside operating hours should produce a no-service or service-start message instead of a fabricated arrival.

## Publish to the Alexa Skill Store

1. Replace `SUPPORT_EMAIL` in both files under `public/`.
2. Host those static pages on a public HTTPS site, such as GitHub Pages, CloudFront/S3, or an existing website.
3. Complete **Distribution** using `docs/store-listing.md`.
4. Create original 108×108 and 512×512 PNG skill icons. Do not use NC State or Passio trademarks without permission.
5. Complete **Privacy & Compliance**. The skill does not use account linking, advertising, purchases, or Alexa permissions.
6. Run every test in the console’s **Validation** tab.
7. Enable a beta test before public submission.
8. Submit for certification and address any feedback from Amazon.

## Operational notes

- Route and stop catalogs are cached for five minutes; arrivals are always fetched live.
- HTTP requests have a 4.5-second timeout so Alexa can return a useful error within its response window.
- Upstream data is unofficially accessed through Passio GO’s public web API. Before store submission, confirm that your use complies with Passio’s current terms and obtain permission if required.
- This project should be presented as independent and should not imply endorsement by NC State University or Passio Technologies.
- Monitor Lambda errors and latency after launch. Transit provider API changes are the highest operational risk.

## Data-source references

- [NC State Wolfline information](https://transportation.ncsu.edu/wolfline/)
- [NC State Passio GO](https://ncstate.passiogo.com/)
- [PassioGo Python API documentation](https://passiogo.readthedocs.io/en/main/)
- [Alexa custom skill build process](https://developer.amazon.com/en-US/docs/alexa/custom-skills/steps-to-build-a-custom-skill.html)
- [Alexa skill certification requirements](https://developer.amazon.com/en-US/docs/alexa/custom-skills/certification-requirements-for-custom-skills.html)
- [AWS Lambda runtimes](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html)

