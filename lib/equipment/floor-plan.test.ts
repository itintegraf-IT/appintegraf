import { describe, expect, it } from "vitest";
import { roomLocationFromPlan, planFitScale, planMinScale } from "./floor-plan";

describe("roomLocationFromPlan", () => {
  const plan = { floor_label: "2NP", building: "Administrativa" };

  it("prázdné patro a budovu doplní z plánku", () => {
    expect(roomLocationFromPlan({ floor: null, building: null }, plan, {})).toEqual({ floor: "2NP", building: "Administrativa" });
  });

  it("vyplněné hodnoty nepřepíše", () => {
    expect(roomLocationFromPlan({ floor: "1NP", building: "Hala" }, plan, {})).toEqual({});
  });

  it("co uživatel posílá sám, nedoplňuje", () => {
    expect(roomLocationFromPlan({ floor: null, building: null }, plan, { floor: true })).toEqual({ building: "Administrativa" });
  });

  it("plánek bez budovy doplní jen patro", () => {
    expect(roomLocationFromPlan({ floor: " ", building: null }, { floor_label: "1NP", building: null }, {})).toEqual({ floor: "1NP" });
  });
});

describe("zvětšení plánku na telefonu", () => {
  it("přizpůsobení šířce: menší okno → menší zvětšení, nikdy víc než skutečná velikost", () => {
    expect(planFitScale(390, 1900)).toBeCloseTo(0.205, 3);
    expect(planFitScale(360, 5000)).toBeCloseTo(0.072, 3);
    expect(planFitScale(1200, 800)).toBe(1);
    expect(planFitScale(0, 800)).toBe(1);
  });

  it("nejmenší zvětšení 0,1 — u velmi širokého plánku tolik, aby se vešel celý", () => {
    expect(planMinScale(planFitScale(360, 5000))).toBeCloseTo(0.072, 3);
    expect(planMinScale(planFitScale(390, 1900))).toBe(0.1);
  });
});
