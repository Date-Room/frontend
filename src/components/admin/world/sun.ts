/**
 * Where the sun is, and so where it is evening. Pure astronomy from the
 * clock (good to about a degree); no time zones and nothing looked up.
 */
const RAD = Math.PI / 180;

/** The point on Earth with the sun straight overhead. */
export function subsolarPoint(at: Date): { lon: number; lat: number } {
  const days = at.getTime() / 86_400_000 - 10_957.5; // since J2000
  const g = (357.529 + 0.98560028 * days) * RAD;
  const q = 280.459 + 0.98564736 * days;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = 23.439 * RAD;
  const lat = Math.asin(Math.sin(e) * Math.sin(l)) / RAD;
  const rightAscension = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / RAD;
  const siderealDegrees = 280.46061837 + 360.98564736629 * days;
  return { lon: wrap(rightAscension - siderealDegrees), lat };
}

/** Any longitude, as -180..180. */
export function wrap(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

export type SkyPhase = "morning" | "day" | "evening" | "night";

/** What the sky is doing there: evening runs from just before sunset until
 *  about eleven by the sun. */
export function skyPhase(place: { lon: number; lat: number }, at: Date): SkyPhase {
  const sun = subsolarPoint(at);
  const hourAngle = wrap(place.lon - sun.lon);
  const altitude =
    Math.asin(
      Math.sin(place.lat * RAD) * Math.sin(sun.lat * RAD) +
        Math.cos(place.lat * RAD) * Math.cos(sun.lat * RAD) * Math.cos(hourAngle * RAD),
    ) / RAD;
  if (altitude > 6) return "day";
  if (hourAngle > 0) return hourAngle < 165 ? "evening" : "night";
  return altitude > -6 ? "morning" : "night";
}

export const PHASE_LABEL: Record<SkyPhase, string> = {
  morning: "Early morning there now",
  day: "Daytime there now",
  evening: "Evening there now",
  night: "Night there now",
};

/** The sunset half of the day/night line, as points from pole to pole. */
export function duskLine(at: Date): [number, number][] {
  const sun = subsolarPoint(at);
  const out: [number, number][] = [];
  // Points 90 degrees from the sun, on the side that is turning into night.
  for (let bearing = 4; bearing <= 176; bearing += 4) {
    const b = bearing * RAD;
    const lat = Math.asin(Math.cos(sun.lat * RAD) * Math.cos(b));
    const lon = Math.atan2(Math.sin(b), -Math.sin(sun.lat * RAD) * Math.cos(b));
    out.push([wrap(sun.lon + lon / RAD), lat / RAD]);
  }
  return out;
}
