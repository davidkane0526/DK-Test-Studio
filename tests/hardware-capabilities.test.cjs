'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const caps = require('../integrations/dkds-native/hardware-capabilities.js');
const protocol = require('../integrations/dkds-native/kxci-protocol.js');
test('SMU module limits use the identified module and selected voltage range', () => {
  const medium = caps.getSmuLimits({ type: 'SMU', family: 'SMU' }, 200, 0.01);
  assert.equal(medium.maxComplianceA, 0.0105);
  assert.equal(medium.voltageRangeNominalV, 200);
  assert.equal(medium.requiresInterlock, true);
  const high = caps.getSmuLimits({ type: 'HPSMU', family: 'SMU' }, 20, 1);
  assert.equal(high.maxComplianceA, 1.05);
  assert.equal(high.availableCurrentRangesA.at(-1), 1);
  const mediumAt210 = caps.getSmuLimits({ type: 'SMU', family: 'SMU' }, 210, 0.01);
  assert.equal(mediumAt210.maxComplianceA, 0.01);
  assert.equal(mediumAt210.availableCurrentRangesA.at(-1), 0.01);
  assert.throws(() => caps.getSmuLimits({ type: 'SMU', family: 'SMU' }, 210, 0.0101), /理论上限/);
  const highAt21 = caps.getSmuLimits({ type: 'HPSMU', family: 'SMU' }, 21, 1);
  assert.equal(highAt21.maxComplianceA, 1);
  assert.throws(() => caps.getSmuLimits({ type: 'HPSMU', family: 'SMU' }, 21, 1.01), /理论上限/);
  const unknown = caps.getSmuLimits({ type: 'SMU', family: 'SMU', physicalIdentityVerified: false }, 20, 0.01);
  assert.equal(unknown.known, false);
  assert.equal(unknown.maxComplianceA, null);
  assert.equal(high.voltageRangeNominalV, 20);
  const pa = caps.getSmuLimits({ type: 'SMUPA', family: 'SMU' }, 20, 1e-10);
  assert.equal(pa.minComplianceA, 1e-10);
  assert.throws(() => caps.getSmuLimits({ type: 'SMU', family: 'SMU' }, 20, 1e-10), /最小值/);
  assert.throws(() => caps.getSmuLimits({ type: 'SMU', family: 'SMU' }, 200, 0.011), /理论上限/);
});
test('PMU and PGU load line and Segment Arb limits are module-specific', () => {
  const pmu = caps.getPulseOutputLimits('pmu', 40, 50);
  assert.equal(pmu.maxVoltageV, 20);
  assert.equal(pmu.maxCurrentA, 0.4);
  const pg10 = caps.getSegmentArbLimits('pgu', 10);
  const pm10 = caps.getSegmentArbLimits('pmu', 10);
  const pm40 = caps.getSegmentArbLimits('pmu', 40);
  assert.equal(pg10.minSegmentS, 1e-8);
  assert.match(pg10.hardwareMinSegmentNote, /PGU 10 V.*10 ns/);
  assert.equal(pg10.kxciMinSegmentS, 1e-8);
  assert.equal(pm10.minSegmentS, 2e-8);
  assert.equal(pm40.minSegmentS, 2e-8);
  assert.equal(pm40.kxciMinSegmentS, 5e-8);
  assert.equal(pm40.maxSegments, 2048);
  assert.equal(pm40.maxSegmentS, 40);
  assert.equal(pm40.kxciMaxSegmentS, 1);
  assert.equal(pm40.timeResolutionS, 1e-8);
  assert.equal(pm40.maxSegmentsPerCommand, 128);
  assert.equal(pm40.kxciMaxArrayValuesPerCommand, 128);
  assert.equal(pm40.maxSequenceLoops, 1e12);
  const pmuTiming = caps.getPulseTimingRecommendation(10, 0.01, true);
  assert.equal(pmuTiming.periodMinS, 120e-9);
  assert.equal(pmuTiming.pulseWidthMinS, 60e-9);
  assert.equal(pmuTiming.transitionMinS, 20e-9);
  assert.equal(pmuTiming.kxciInterfaceTiming.periodMinS, 60e-9);
  const pguTiming = caps.getPulseTimingRecommendation(10, null, false, 'pgu');
  assert.equal(pguTiming.periodMinS, 20e-9);
  assert.equal(pguTiming.kxciInterfaceTiming.periodMinS, 20e-9);
  const pgu40Low = caps.getPulseTimingRecommendation(40, null, false, 'pgu', false, 5);
  const pgu40High = caps.getPulseTimingRecommendation(40, null, false, 'pgu', false, 20);
  assert.equal(pgu40Low.periodMinS, 100e-9);
  assert.equal(pgu40Low.transitionMinS, 30e-9);
  assert.equal(pgu40High.transitionMinS, 100e-9);
  const pgu40Boundary = caps.getPulseTimingRecommendation(40, null, false, 'pgu', false, 10);
  assert.equal(pgu40Boundary.transitionMinS, null);
  assert.equal(pgu40Boundary.transitionSelection, 'exactly-10V-not-specified-in-manual');
  assert.throws(() => caps.getPulseTimingRecommendation(10, null, true, 'pgu'), /不具备电流测量/);
  assert.deepEqual(caps.getPmuCurrentRanges(10, false), [1e-2, 2e-1]);
  assert.deepEqual(caps.getPmuCurrentRanges(40, false), [1e-4, 1e-2, 8e-1]);
  assert.deepEqual(caps.getPmuCurrentRanges(40, true), [1e-4, 1e-2, 8e-1]);
  assert.deepEqual(caps.getPmuCurrentRanges(10, true), [1e-7, 1e-6, 1e-5, 1e-4, 1e-3, 1e-2, 2e-1]);
  const rpmTiming10 = caps.getPulseTimingRecommendation(10, 1e-7, true, 'pmu', true);
  const rpmTiming40 = caps.getPulseTimingRecommendation(40, 1e-4, true, 'pmu', true);
  assert.equal(rpmTiming10.rpmTimingStatus, 'published-typical');
  assert.equal(rpmTiming10.rpmTypicalTiming.recommendedMinPulseWidthS, 134e-6);
  assert.equal(rpmTiming40.rpmTypicalTiming.recommendedMinPulseWidthS, 6.4e-6);
  const rpmTiming10High = caps.getPulseTimingRecommendation(10, 2e-1, true, 'pmu', true);
  assert.equal(rpmTiming10High.rpmTypicalTiming.recommendedMinPulseWidthS, 70e-9);
  const rpmTiming40Fast = caps.getPulseTimingRecommendation(40, 1e-2, true, 'pmu', true);
  assert.equal(rpmTiming40Fast.rpmTypicalTiming.recommendedMinPulseWidthS, 770e-9);
  const rpmTiming40High = caps.getPulseTimingRecommendation(40, 8e-1, true, 'pmu', true);
  assert.equal(rpmTiming40High.rpmTypicalTiming.recommendedMinPulseWidthS, 770e-9);
  const pmuOnlyTiming = caps.getPulseTimingRecommendation(10, 2e-1, true, 'pmu', false);
  assert.equal(pmuOnlyTiming.publishedTypicalTiming.recommendedMinPulseWidthS, 70e-9);
  const pmu40High = caps.getPulseTimingRecommendation(40, null, false, 'pmu', false, 20);
  assert.equal(pmu40High.transitionMinS, 100e-9);
  const capture = caps.getPmuCaptureBudget(1, null);
  assert.equal(capture.maxPointsPerChannel, 999999);
  assert.equal(capture.hardwareMaxPointsExclusivePerChannel, 1000000);
  assert.equal(capture.interfaceMaxPointsPerChannel, 65536);
  assert.equal(capture.interfaceDataBufferCapacityPointsPerChannel, 65536);
  assert.equal(capture.interfaceMaxGeneratedPointsPerChannel, 65536);
  assert.equal(capture.maxSampleRateHz, 999999);
  assert.equal(capture.kxciMaxSampleRateHz, 65536);
  assert.equal(capture.clariusItmMaxPointsPerChannel, 4096);
  assert.equal(capture.clariusUtmMaxPointsPerChannel, 65536);
  assert.equal(capture.sampleCountFormula, 'measureWindowS × sampleRateHz × pulseCount × sweepPoints × stepPoints');
  const multiPulsePlan = caps.getPmuCaptureBudget(1, 1e-3, null, { pulseCount: 50, sweepPoints: 20, stepPoints: 1 });
  assert.equal(multiPulsePlan.totalMeasureDurationS, 1);
  assert.equal(multiPulsePlan.measurementCount, 1000);
  assert.equal(multiPulsePlan.sampleCountAtSelectedRate, 999999);
  assert.equal(multiPulsePlan.hardwareCompatible, true);
  assert.equal(multiPulsePlan.clariusItmCompatible, false);
  assert.equal(multiPulsePlan.clariusUtmCompatible, false);
  assert.equal(capture.hardwareCompatible, true);
  assert.equal(capture.clariusItmCompatible, false);
  assert.equal(capture.clariusUtmCompatible, false);
  assert.equal(capture.kxciCompatible, false);
  assert.equal(caps.getPmuCaptureBudget(1, null, 65535).kxciCompatible, true);
  assert.equal(caps.getPmuCaptureBudget(1, null, 65536).kxciCompatible, true);
  assert.equal(caps.getPmuCaptureBudget(1, null, 65536).kxciBoundaryStatus, 'exact-upper-bound-ambiguous');
  assert.equal(caps.getPmuCaptureBudget(1, null, 65537).kxciCompatible, false);
  assert.equal(caps.getPmuCaptureBudget(1, null, 999999).maxPointsPerChannel, 999999);
  assert.throws(() => caps.getPmuCaptureBudget(1, null, 1000000), /采样率必须/);
  assert.equal(capture.interfaceLimitVerificationStatus, 'provisional-pending-rev-f-content-verification');
  assert.equal(caps.DATABASE.safetyPolicies.pulse.latestIndexListedKxciRevision, '4200A-KXCI-907-01F, 09 Oct 2026');
  assert.equal(caps.DATABASE.safetyPolicies.pulse.latestKxciRevisionContentVerified, false);
  const manualIndex = caps.DATABASE.sources.find(source => source.id === 'tek-4200a-current-manual-index');
  assert.equal(manualIndex.observedManualRevisions.PMU.contentRetrieved, true);
  assert.equal(manualIndex.observedManualRevisions.PMU.partNumber, '4200A-PMU-900-01D');
  assert.equal(manualIndex.indexObservationCheckedAt, '2026-11-16');
  assert.equal(manualIndex.indexConflicts.PMU.openedModelSupportPage.partNumber, '4200A-PMU-900-01C');
  assert.equal(manualIndex.indexConflicts.PMU.manualSpecificListing.partNumber, '4200A-PMU-900-01D');
  assert.equal(caps.DATABASE.safetyPolicies.pulse.pmuRevisionIndexConflictStatus, 'inconsistent-official-listings');
  assert.equal(caps.DATABASE.safetyPolicies.pulse.latestIndexListedPmuRevision, '4200A-PMU-900-01D, 22 Oct 2026');
  assert.equal(caps.DATABASE.safetyPolicies.pulse.latestPmuRevisionContentVerified, false);
  assert.equal(caps.DATABASE.safetyPolicies.pulse.numericPmuSpecsCurrentlyGroundedInRevision, '4200A-PMU-900-01C, May 2024');
});
test('chassis power is calculated from KXCI inventory and active test channels', () => {
  const inventory = { slots: [
    { type: 'HPSMU', family: 'SMU', channel: 1, powerClass: 'high' },
    { type: 'PMU', family: 'PMU', channel: 1, rpmCount: 0 },
    { type: 'VPU', family: 'PGU', channel: 2, rpmCount: 0 }
  ], unknownModules: [] };
  const p = caps.calculateChassisPower({
    inventory, activeSmuChannels: [1],
    activePulseChannels: [{ family: 'PMU', cardIndex: 1, rangeV: 40 }, { family: 'PGU', cardIndex: 2, rangeV: 10 }]
  });
  assert.equal(p.known, true);
  assert.equal(p.nPMU, 1);
  assert.equal(p.nPGU, 1);
  assert.equal(p.nHPSMU, 1);
  assert.equal(p.totalW, 29.4 + 50.4 + 45 + 54.6 + 8.4);
  assert.equal(p.withinLimit, true);
  const unknown = caps.calculateChassisPower({ inventory: { slots: [], unknownModules: [{ raw: 'MYSTERY' }] } });
  assert.equal(unknown.known, false);
});
test('KXCI option parsing distinguishes RPM bindings and logical VS/VM roles', () => {
  const p = protocol.parseOptions('SMU1,HPSMUPA2,PMU1RPM1-2,VPU1,CVU1,VS1,VM1');
  assert.equal(p.knownModules.length, 4);
  assert.equal(p.slots[2].type, 'PMURPM');
  assert.equal(p.slots[2].rpmCount, 2);
  assert.equal(p.slots[3].family, 'PGU');
  assert.equal(p.slots[5].capabilityStatus, 'physical-variant-required');
  assert.equal(p.hardwareLimitsVerified, false);
});

test('exported module database includes dedicated safety policies for all non-SMU module families', () => {
  const p = caps.DATABASE.safetyPolicies;
  assert.equal(p.cvu.requiresExactVariantIdentification, true);
  assert.equal(p.cvu.optionalPowerModule.unverifiedPowerOptionBlocksHighVoltageBias, true);
  assert.equal(p.vsVm.VS.maximumSourceVoltageV, 20);
  assert.equal(p.vsVm.VM.sourceOutputSupported, false);
  assert.equal(p.accessories.PA.allowedHostFamily, 'SMU');
  assert.equal(p.accessories.RPM.allowedHostFamily, 'PMU');
  assert.equal(p.switchMatrix.CVIV.forbidDirectMainsConnection, true);
  assert.equal(p.switchMatrix.CVIV.maximumVoltagePerSignalPathV, 210);
  assert.equal(p.switchMatrix.CVIV.biasTeeModes.biasTSmuCvHiLo.maximumDcCurrentA, 1);
  assert.equal(p.switchMatrix.CVIV.biasTeeModes.biasTSmuLoICvHiLo.maximumDcCurrentA, 1e-4);
  assert.equal(p.switchMatrix.CVIV.specialDifferentialMode.maximumDifferentialVoltageV, 400);
  assert.equal(p.switchMatrix.CVIV.specialDifferentialMode.requiresThreeSynchronizedSmuChannels, true);
  assert.equal(p.switchMatrix.CVIV.specialDifferentialMode.packagedDevicesOnly, true);
  assert.equal(caps.DATABASE.modules.CVIV.specialDifferentialMode.waferLevelAllowed, false);
  assert.equal(p.groundUnit.GNDU.doNotUseAsVoltageSource, true);
  const unknownCvu = caps.getCvuCapabilities(null, { powerOptionRequested: true });
  assert.equal(unknownCvu.known, false);
  assert.equal(unknownCvu.powerOption, null);
  const unverifiedPower = caps.getCvuCapabilities('4215-CVU', { powerOptionRequested: true });
  assert.equal(unverifiedPower.powerOptionStatus, 'requested-but-not-verified-by-inventory');
  assert.equal(unverifiedPower.highVoltageBiasAllowed, false);
  assert.equal(unverifiedPower.powerOption, null);
  const callerClaim = caps.getCvuCapabilities('4215-CVU', { powerOptionRequested: true, powerOptionVerified: true });
  assert.equal(callerClaim.powerOptionStatus, 'requested-but-not-verified-by-inventory');
  assert.equal(callerClaim.highVoltageBiasAllowed, false);
  assert.equal(callerClaim.powerOption, null);
  const verifiedPower = caps.getCvuCapabilities('4215-CVU', {
    powerOptionRequested: true,
    inventory: { hardwareLimitsVerified: true, verifiedOptions: ['4200-CVU-PWR'] }
  });
  assert.equal(verifiedPower.powerOptionStatus, 'verified');
  assert.equal(verifiedPower.highVoltageBiasAllowed, true);
  assert.equal(verifiedPower.powerOption.differentialMaxV, 400);
});

test('every capability and safety-policy source reference resolves to an exported manufacturer source', () => {
  const ids = new Set(caps.DATABASE.sources.map(source => source.id));
  const visit = (value, path = 'DATABASE') => {
    if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (key === 'sourceRefs') {
        for (const id of child) assert.equal(ids.has(id), true, path + ' references missing source ' + id);
      } else visit(child, path + '.' + key);
    }
  };
  visit(caps.DATABASE);
  for (const [name, module] of Object.entries(caps.DATABASE.modules)) {
    assert.ok(Array.isArray(module.sourceRefs) && module.sourceRefs.length, name + ' must cite its manufacturer source records');
  }
  for (const [name, policy] of Object.entries(caps.DATABASE.safetyPolicies)) {
    assert.ok((Array.isArray(policy.sourceRefs) && policy.sourceRefs.length) || typeof policy.policyBasis === 'string',
      name + ' safety policy must cite manufacturer sources or state its software-policy basis');
  }
});


test('native range controls use the verified channel, preamp and voltage peaks', () => {
  const native = require('../integrations/dkds-native/hardware-capabilities.js');
  const slot = (channel, physicalType) => ({
    channel, family: 'SMU', physicalType,
    physicalIdentityVerified: true, ratingsVerified: true
  });
  const slots = [slot(1, 'SMU'), slot(2, 'HPSMUPA'),
    {...slot(3, 'SMUPA'), physicalIdentityVerified: false}, slot(9, 'SMUPA')];
  const connection = {phase: 'connected', inventory: {slots}};
  const ranges = (resource, peaks) => native.verifiedCurrentRanges(connection, resource, peaks);
  assert.equal(ranges('SMU1', [2])[0], 1e-7);
  assert.equal(ranges('SMU1', [2]).at(-1), 0.1);
  assert.equal(ranges('SMU2', [2])[0], 1e-12);
  assert.equal(ranges('SMU2', [2]).at(-1), 1);
  assert.equal(ranges('SMU2', [2, 200]).at(-1), 0.1);
  assert.equal(ranges('SMU9', [2])[0], 1e-12);
  assert.deepEqual(ranges('SMU1', [211]), []);
  assert.equal(ranges('SMU3', [2]), null);
  assert.equal(ranges('SMU4', [2]), null);
  assert.equal(ranges('GNDU', [0]), null);
  assert.equal(native.verifiedCurrentRanges({...connection,phase:'disconnected'}, 'SMU2', [2]), null);
});
