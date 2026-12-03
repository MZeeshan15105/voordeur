// VOORDEUR SETTINGS
// Don't like a change? Set it to false (or change the number), save, and push to GitHub.
// After about a minute the live app uses the new setting. Nothing else needs editing.

export const SETTINGS = {
  // How far before the door the arrival view starts (door, side, bell, floor), in metres.
  arrivalMetres: 60,

  // Speed of the demo ride in km/h. It used to be 40.
  demoSpeedKmh: 20,

  // House numbers on every building when you zoom in to street level.
  // false = no house numbers (as before).
  houseNumbers: true,

  // Larger street names (12 to 17 px) and place names (13 px), easier to read on the bike.
  // false = the old, smaller sizes (10 to 12.5 px and 11 px).
  bigLabels: true,

  // Day mode: buildings a warm grey, clearly darker than the ground.
  // false = the old very light colour, almost the same as the ground.
  darkerDayBuildings: true,

  // The green glow on the door at arrival: how many times it pulses before it stops.
  // 0 = it never stops (as before).
  doorGlowPulses: 3,
};
