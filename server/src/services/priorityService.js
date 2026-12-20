const HOUR_MS = 60 * 60 * 1000;
const MAX_AGE_HOURS = 168;

function roundedPoints(value) {
  return Math.round(value * 100) / 100;
}

export function getPriorityDetails(fault, equipmentCriticality, now = new Date()) {
  const downtimeStart = new Date(fault.downSince).getTime();
  const stoppedAt = fault.resolvedAt ? new Date(fault.resolvedAt).getTime() : now.getTime();
  const ageHours = Math.max(0, Math.min(MAX_AGE_HOURS, (stoppedAt - downtimeStart) / HOUR_MS));

  const factors = [
    {
      key: 'severity',
      label: 'Fault severity',
      input: fault.severity,
      maxPoints: 35,
      points: roundedPoints((fault.severity / 5) * 35),
      reason: `Severity ${fault.severity} of 5 contributes ${roundedPoints((fault.severity / 5) * 35)} of 35 points.`
    },
    {
      key: 'criticality',
      label: 'Equipment criticality',
      input: equipmentCriticality,
      maxPoints: 30,
      points: roundedPoints((equipmentCriticality / 5) * 30),
      reason: `Equipment criticality ${equipmentCriticality} of 5 contributes ${roundedPoints((equipmentCriticality / 5) * 30)} of 30 points.`
    },
    {
      key: 'impact',
      label: 'Laboratory impact',
      input: fault.impact,
      maxPoints: 25,
      points: roundedPoints((fault.impact / 5) * 25),
      reason: `Impact ${fault.impact} of 5 contributes ${roundedPoints((fault.impact / 5) * 25)} of 25 points.`
    },
    {
      key: 'downtimeAge',
      label: 'Time down',
      input: roundedPoints(ageHours),
      maxPoints: 10,
      points: roundedPoints((ageHours / MAX_AGE_HOURS) * 10),
      reason: `${roundedPoints(ageHours)} hours down contributes ${roundedPoints((ageHours / MAX_AGE_HOURS) * 10)} of 10 aging points.`
    }
  ];

  const score = Math.round(factors.reduce((total, factor) => total + factor.points, 0));
  const band = score >= 75 ? 'high' : score >= 50 ? 'medium' : 'low';

  return {
    priorityScore: score,
    priorityBand: band,
    priorityExplanation: {
      summary: `Priority is ${band} because the combined score is ${score} out of 100.`,
      factors
    }
  };
}

export function getFaultDowntimeHours(fault, now = new Date()) {
  const start = new Date(fault.downSince).getTime();
  const end = fault.resolvedAt ? new Date(fault.resolvedAt).getTime() : now.getTime();
  return Math.max(0, (end - start) / HOUR_MS);
}
