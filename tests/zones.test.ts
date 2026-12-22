import { describe, expect, it } from "vitest";
import { fromParts, stepDate, toParts, withField } from "../core/dates";
import { FIXED_OFFSETS, fixedId, fromZoneDate, isZone, offsetMinutes, parseFixed, toZoneDate, zoneLabel, zoneLng } from "../core/zones";

const summer = fromParts(2026, 6, 21, 12, 0);
const winter = fromParts(2026, 12, 21, 12, 0);

describe("zonas horarias", () => {
  it("entiende los desfases fijos y rechaza lo demás", () => {
    expect(parseFixed("UTC")).toBe(0);
    expect(parseFixed("UTC+5:30")).toBe(330);
    expect(parseFixed("UTC-3")).toBe(-180);
    expect(parseFixed("UTC+15")).toBeNull();
    expect(parseFixed("Europe/Madrid")).toBeNull();
    for (const m of FIXED_OFFSETS) expect(parseFixed(fixedId(m))).toBe(m);
    expect(isZone("Europe/Madrid")).toBe(true);
    expect(isZone("Marte/Olympus")).toBe(false);
  });

  it("las zonas con nombre siguen el horario de verano", () => {
    expect(offsetMinutes("Europe/Madrid", summer)).toBe(120);
    expect(offsetMinutes("Europe/Madrid", winter)).toBe(60);
    expect(offsetMinutes("America/New_York", summer)).toBe(-240);
    expect(offsetMinutes("America/New_York", winter)).toBe(-300);
    expect(offsetMinutes("Asia/Kolkata", summer)).toBe(330);
    expect(zoneLabel("Europe/Madrid", summer)).toBe("UTC+2");
    expect(zoneLabel("Asia/Kolkata", winter)).toBe("UTC+5:30");
  });

  it("la hora de pared de una zona se lee con toParts y vuelve al mismo instante", () => {
    const wall = toParts(toZoneDate(summer, "Europe/Madrid"));
    expect([wall.hour, wall.minute, wall.day]).toEqual([14, 0, 21]);
    for (const id of ["UTC", "UTC+9", "UTC-3:30", "Europe/Madrid", "America/New_York", "Pacific/Auckland"]) {
      for (const t of [summer, winter, fromParts(2026, 3, 29, 1, 30)]) {
        expect(fromZoneDate(toZoneDate(t, id), id)).toBeCloseTo(t, 9);
      }
    }
  });

  it("al cruzar la medianoche cambia también el día", () => {
    const late = fromParts(2026, 12, 21, 23, 30);
    const tokyo = toParts(toZoneDate(late, "UTC+9"));
    expect([tokyo.day, tokyo.hour, tokyo.minute]).toEqual([22, 8, 30]);
  });

  it("editar la hora en una zona mueve el instante UTC en consecuencia", () => {
    const id = "UTC+2";
    const wall = withField(toZoneDate(summer, id), "hour", 9);
    expect(toParts(fromZoneDate(wall, id)).hour).toBe(7);
    const next = stepDate(toZoneDate(summer, id), "hour", 1);
    expect(toParts(fromZoneDate(next, id)).hour).toBe(13);
  });

  it("el meridiano de la zona es 15° por hora hacia el este", () => {
    expect(zoneLng(0)).toBe(0);
    expect(zoneLng(120)).toBe(30);
    expect(zoneLng(-300)).toBe(-75);
    expect(zoneLng(330)).toBeCloseTo(82.5, 9);
    expect(zoneLng(720)).toBe(-180);
  });

  it("cada indicativo UTC±N cae en el meridiano 15°·N (UTC±12 en el antimeridiano)", () => {
    for (let n = -11; n <= 11; n += 1) expect(zoneLng(n * 60)).toBe(15 * n);
    expect(Math.abs(zoneLng(12 * 60))).toBe(180);
  });
});
