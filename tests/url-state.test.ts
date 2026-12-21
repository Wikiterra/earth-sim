import { describe, expect, it } from "vitest";
import { SimState } from "../sim/state";
import { fromQuery, fromStored, toQuery, toStored } from "../sim/url-state";

const initial = new SimState().toJSON();

describe("estado en la URL", () => {
  it("de partida no escribe nada y conserva el idioma", () => {
    expect(toQuery(initial, initial)).toBe("");
    expect(toQuery(initial, initial, "?lang=de&demo=2")).toBe("?lang=de");
  });

  it("ida y vuelta de lo que cambia", () => {
    const state = new SimState({ WorldShape: "rect", ObserverLat: 40.4, ShowStars: true, MapStyle: "carto", DateTime: 400.25 });
    const query = toQuery(state.toJSON(), initial);
    expect(query).toContain("shape=rect");
    expect(query).toContain("at=40.4,15");
    expect(query).not.toContain("ShowStars");
    const stored = JSON.stringify(toStored(state.toJSON(), initial));
    const back = new SimState({ ...fromStored(stored, initial), ...fromQuery(query, initial) });
    expect(back.ShowStars).toBe(true);
    expect(back.WorldShape).toBe("rect");
    expect(back.ObserverLat).toBeCloseTo(40.4, 4);
    expect(back.MapStyle).toBe("carto");
    expect(back.DateTime).toBeCloseTo(400.25, 3);
  });

  it("a pie añade rumbo y altura, y nada de la cámara", () => {
    const state = new SimState({ WalkMode: true, WalkHeading: 90, WalkAltitude: 1200, CameraHeight: 70 });
    const query = toQuery(state.toJSON(), initial);
    expect(query).toBe("?walk=90,1200");
    expect(fromQuery(query, initial)).toEqual({ WalkMode: true, WalkHeading: 90, WalkAltitude: 1200 });
  });

  it("sigue leyendo los enlaces largos", () => {
    expect(fromQuery("?lat=40&lng=-3&ShowStars=1&WalkMode=1", initial)).toEqual({ ObserverLat: 40, ObserverLong: -3, ShowStars: true, WalkMode: true });
  });

  it("descarta lo guardado que no vale", () => {
    expect(fromStored("no es json", initial)).toEqual({});
    expect(fromStored('{"Zoom":"mucho","ShowStars":true,"ObserverLat":3}', initial)).toEqual({ ShowStars: true });
  });

  it("ignora valores que no son del tipo", () => {
    expect(fromQuery("?lat=abc&Zoom=&date=ayer", initial)).toEqual({});
  });
});
