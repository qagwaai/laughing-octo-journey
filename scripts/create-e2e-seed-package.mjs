import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { crc32 } from 'node:zlib';

const [serverRootArgument, outputDirectoryArgument] = process.argv.slice(2);
if (!serverRootArgument || !outputDirectoryArgument) {
  throw new Error('Usage: node create-e2e-seed-package.mjs <server-root> <output-directory>');
}

const serverRoot = path.resolve(serverRootArgument);
const outputDirectory = path.resolve(outputDirectoryArgument);
const serverRequire = createRequire(path.join(serverRoot, 'package.json'));
const { EPOCH, buildSol, buildLegacyMarkets, buildCopperVale, buildCatalogs } = serverRequire(
  './scripts/lib/seed-package-components',
);
const { MessageHandlerContext } = serverRequire('./src/handlers/message-handler-context');
const { createSeedMarketPayload } = serverRequire('./src/handlers/context/context-bootstrap-service');
const { materializeStationSnapshotAsync } = serverRequire('./src/handlers/context/orbital-math');
const { buildSeededCelestialBodiesForSolarSystem } = serverRequire('./src/model/solar-system-celestial-seed');
const { buildJaxSeed } = serverRequire('./src/model/captain-seed');
const { sha256 } = serverRequire('./src/model/copper-vale-catalog-reconciliation');
const { validateSeedComponents } = serverRequire('./src/db/service/seed-components-validation');
const { validateSeedSchemas } = serverRequire('./src/db/service/seed-schema-validation');
const { prepareSeedPackage } = serverRequire('./src/db/service/seed-package-manifest');
const { selectSeedPackage } = serverRequire('./src/db/service/seed-package-selection');

const packageVersion = '1.0.0';
const nonSolSystems = ['alpha-centauri', 'barnards-star'];
const components = {
  nonSolDelivery: 'seed/non-sol-delivery.zip',
  sol: 'seed/sol.json',
  npcs: 'seed/npcs.json',
  copperValeSeed: 'seed/copper-vale-seed.json',
  copperValeDensity: 'seed/copper-vale-density.json',
  legacyMarkets: 'seed/legacy-markets.json',
  stars: 'catalog/stars.json',
  solarSystems: 'catalog/solar-systems.json',
  fieldPolicy: 'metadata/field-policy.json',
  exoplanetLicense: 'attribution/exoplanet-license.md',
  exoplanetReferences: 'attribution/exoplanet-references.json',
  solComets: 'attribution/sol-comets.json',
  solSatellites: 'attribution/sol-satellites.json',
  solSources: 'attribution/sol-sources.txt',
};

function jsonBytes(value) {
  return Buffer.from(`${JSON.stringify(value)}\n`);
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function zip(files) {
  const localRecords = [];
  const directoryRecords = [];
  let localOffset = 0;

  for (const [filename, value] of files) {
    const name = Buffer.from(filename);
    const bytes = Buffer.from(value);
    const checksum = crc32(bytes);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(bytes.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(name.length, 26);
    localRecords.push(local, name, bytes);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(bytes.length, 20);
    central.writeUInt32LE(bytes.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(localOffset, 42);
    directoryRecords.push(central, name);
    localOffset += local.length + name.length + bytes.length;
  }

  const directory = Buffer.concat(directoryRecords);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localRecords, directory, end]);
}

function linkedPlan(payload) {
  return { ...payload, planSha256: sha256(payload) };
}

async function buildDeliveryArchive(preservedBySystem) {
  const records = [];
  const nonStationMarket = Object.values(preservedBySystem)
    .flat()
    .find((market) => market.siteType === 'free-floating');
  if (!nonStationMarket) throw new Error('No synthetic free-floating market template found');

  for (const systemId of nonSolSystems) {
    const markets = preservedBySystem[systemId];
    const bodies = buildSeededCelestialBodiesForSolarSystem(systemId, EPOCH);
    const host = bodies.find((body) => body.bodyType === 'planet');
    if (!host || !Number.isFinite(host.physicalCatalog?.meanRadiusKm)) {
      throw new Error(`No synthetic market host found for ${systemId}`);
    }
    const context = new MessageHandlerContext({
      databaseService: null,
      log: () => {},
      getCurrentTimestamp: () => EPOCH,
    });
    const bodiesById = new Map(bodies.map((body) => [body.id, body]));
    context.getCelestialBodyByIdAsync = async (id) => bodiesById.get(id) || null;
    const orbit = nonStationMarket.trajectory.orbit;
    const payload = createSeedMarketPayload(
      context,
      {
        ...nonStationMarket,
        marketId: `e2e-${systemId}-bulk-market`,
        solarSystemId: systemId,
        spatial: { ...nonStationMarket.spatial, solarSystemId: systemId },
        trajectory: {
          kind: 'orbital-elements',
          orbit: {
            ...orbit,
            anchorBodyId: host.id,
            anchorBodyName: host.displayName,
            semiMajorAxisKm: (host.physicalCatalog.meanRadiusKm + 5500) / (1 - orbit.eccentricity),
            epoch: EPOCH,
          },
        },
      },
      EPOCH,
    );
    const market = await materializeStationSnapshotAsync(context, payload);
    const bulkPayload = {
      schemaVersion: 'non-sol-bulk-hypothetical-v1',
      systemId,
      status: 'ready',
      baseBodies: bodies,
      generatedBodies: [],
      market,
    };
    const bulkPlan = linkedPlan(bulkPayload);
    const densityPlan = linkedPlan({
      schemaVersion: 'non-sol-market-density-v2',
      systemId,
      status: 'ready',
      baselinePlanSha256: bulkPlan.planSha256,
      markets: [],
      preservedMarkets: markets,
    });
    records.push(
      [`artifacts/non-sol-bulk-v1-delivery/${systemId}.json`, jsonBytes(bulkPlan)],
      [`artifacts/non-sol-market-density-v2/${systemId}.json`, jsonBytes(densityPlan)],
    );
  }

  const manifest = Object.fromEntries(
    records.map(([name, bytes]) => [name, { bytes: bytes.length, sha256: digest(bytes) }]),
  );
  records.push(['delivery-manifest.json', jsonBytes(manifest)]);
  return zip(records);
}

const preservedBySystem = Object.fromEntries(
  nonSolSystems.map((systemId) => [
    systemId,
    serverRequire('./data/non-sol-market-density-baseline-v2.json').markets.filter(
      (market) => market.solarSystemId === systemId,
    ),
  ]),
);
const sol = await buildSol();
const copperVale = buildCopperVale();
const catalogs = buildCatalogs();
const expectedSystemIds = new Set(['sol', 'exo-gj-9066', ...nonSolSystems]);
const solarSystems = catalogs.systems.filter((system) => expectedSystemIds.has(system.id));
const stars = catalogs.stars.filter((star) => expectedSystemIds.has(star.systemId));
if (
  solarSystems.length !== expectedSystemIds.size ||
  solarSystems.some((system) => !expectedSystemIds.has(system.id)) ||
  !stars.length
) {
  throw new Error('Generated synthetic catalog does not match the delivery systems');
}

const delivery = await buildDeliveryArchive(preservedBySystem);
const legacyMarkets = buildLegacyMarkets(preservedBySystem);
const sourceFiles = {
  exoplanetLicense: 'data/LICENSE-exoplanet-catalog.md',
  exoplanetReferences: 'data/exoplanet-references.json',
  solComets: 'data/sol-comets.json',
  solSatellites: 'data/sol-satellites.json',
};
const serverSource = await fs.readFile(path.join(serverRoot, 'src/model/sol-system-catalog.js'), 'utf8');
const attributionEnd = serverSource.indexOf('*/');
if (attributionEnd < 0) throw new Error('Sol catalog attribution header is missing');

const componentValues = {
  nonSolDelivery: delivery,
  sol: { epoch: sol.epoch, bodies: sol.bodies, markets: sol.markets },
  npcs: { owners: sol.owners, busts: [...sol.busts, buildJaxSeed(sol.epoch)] },
  copperValeSeed: copperVale.seed,
  copperValeDensity: copperVale.density,
  legacyMarkets,
  stars,
  solarSystems,
  fieldPolicy: serverRequire('./src/db/service/seed-field-policy.json'),
};
const payloads = {};
for (const [key, name] of Object.entries(components)) {
  if (Object.hasOwn(componentValues, key)) {
    payloads[key] = key === 'nonSolDelivery' ? componentValues[key] : jsonBytes(componentValues[key]);
  } else if (key === 'solSources') {
    payloads[key] = Buffer.from(serverSource.slice(0, attributionEnd + 2));
  } else {
    payloads[key] = await fs.readFile(path.join(serverRoot, sourceFiles[key]));
  }
  if (!payloads[key].length) throw new Error(`Synthetic seed component is empty: ${key}`);
}

const validatedData = await validateSeedComponents(payloads, () => {});
await validateSeedSchemas(validatedData, payloads.nonSolDelivery, () => {});

const manifestComponents = Object.fromEntries(
  Object.entries(components).map(([key, name]) => [
    key,
    { path: name, bytes: payloads[key].length, sha256: digest(payloads[key]) },
  ]),
);
const manifest = {
  schemaVersion: 'stellar-seed-package-v1',
  packageId: 'stellar-universe',
  packageVersion,
  components: manifestComponents,
};
const packageFiles = Object.entries(components).map(([key, name]) => [name, payloads[key]]);
packageFiles.push(['manifest.json', jsonBytes(manifest)]);

await fs.mkdir(outputDirectory, { recursive: true });
const packagePath = path.join(outputDirectory, `seed-package-v${packageVersion}.zip`);
const packageBytes = zip(packageFiles);
await fs.writeFile(packagePath, packageBytes, { flag: 'wx' });
const selectedPackage = await selectSeedPackage(outputDirectory);
const verifiedPackage = await prepareSeedPackage(selectedPackage.filePath, null);
if (verifiedPackage.status !== 'apply' || verifiedPackage.version !== packageVersion) {
  throw new Error('Generated E2E seed package failed manifest verification');
}
console.log(
  JSON.stringify(
    {
      packagePath,
      packageBytes: packageBytes.length,
      syntheticNonSolSystems: nonSolSystems,
      componentsValidated: Object.keys(components).length,
    },
    null,
    2,
  ),
);
