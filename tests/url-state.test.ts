import { describe, expect, it } from "vitest";
import { SimState } from "../sim/state";
import { fromQuery, toQuery } from "../sim/url-state";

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
    expect(query).toContain("ShowStars=1");
    const back = new SimState(fromQuery(query, initial));
    expect(back.WorldShape).toBe("rect");
    expect(back.ObserverLat).toBeCloseTo(40.4, 4);
    expect(back.MapStyle).toBe("carto");
    expect(back.DateTime).toBeCloseTo(400.25, 3);
  });

  it("ignora valores que no son del tipo", () => {
    expect(fromQuery("?lat=abc&Zoom=&date=ayer", initial)).toEqual({});
  });
});
