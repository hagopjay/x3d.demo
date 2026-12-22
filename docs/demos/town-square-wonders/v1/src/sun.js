// Low-precision solar position (NOAA / Meeus simplified): good to ~0.5 degrees, no network.
// Returns azimuth (degrees clockwise from true north) and altitude (degrees above the horizon).
export function sunPosition(date, lat, lon) {
  const rad = Math.PI / 180, d = date.getTime() / 86400000 + 2440587.5 - 2451545.0;   // days since J2000.0
  const g = (357.529 + 0.98560028 * d) * rad;                                          // mean anomaly
  const q = 280.459 + 0.98564736 * d;                                                   // mean longitude
  const L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * rad;                  // ecliptic longitude
  const e = (23.439 - 0.00000036 * d) * rad;                                            // obliquity
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const ha = ((gmst * 15 + lon) * rad - ra);
  const phi = lat * rad;
  const alt = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));
  return { az: (az / rad + 360) % 360, alt: alt / rad };
}
