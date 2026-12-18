import { describe, expect, it } from "vitest";
import { migrateStorage } from "../ui/storage-migration";

function fakeStorage(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

describe("migración de lo guardado en el navegador", () => {
  it("renombra claves y traduce los valores que cambiaron", () => {
    const storage = fakeStorage({
      "earthsim:perfiles": "[1]",
      "earthsim:tema": "claro",
      "earthsim:vista-tiempo": "anio",
      "earthsim:idioma": "de",
    });
    migrateStorage(storage);
    expect(Object.fromEntries(storage.data)).toEqual({
      "earthsim:profiles": "[1]",
      "earthsim:theme": "light",
      "earthsim:time-view": "year",
      "earthsim:language": "de",
    });
  });

  it("no pisa lo que ya está con el nombre actual", () => {
    const storage = fakeStorage({ "earthsim:tema": "claro", "earthsim:theme": "dark" });
    migrateStorage(storage);
    expect(Object.fromEntries(storage.data)).toEqual({ "earthsim:theme": "dark" });
  });
});
