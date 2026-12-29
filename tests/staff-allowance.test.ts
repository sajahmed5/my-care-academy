import { describe, expect, it } from "vitest";
import { parseStaffAllowance, serviceTypeLabel, staffOverAllowance } from "../lib/organisations";

describe("parseStaffAllowance", () => {
  it("takes a whole number", () => {
    expect(parseStaffAllowance("40")).toEqual({ allowance: 40 });
    expect(parseStaffAllowance(" 1 ")).toEqual({ allowance: 1 });
  });

  it("is not set when left empty", () => {
    expect(parseStaffAllowance("")).toEqual({ allowance: null });
    expect(parseStaffAllowance(null)).toEqual({ allowance: null });
  });

  it("refuses anything else, rather than saving it as not set", () => {
    for (const bad of ["0", "-5", "2.5", "1e3", "about 40", "100001"]) {
      expect(parseStaffAllowance(bad).error, bad).toMatch(/whole number/);
    }
  });
});

describe("staffOverAllowance", () => {
  it("is 0 up to and at the allowance", () => {
    expect(staffOverAllowance(40, 12)).toBe(0);
    expect(staffOverAllowance(40, 40)).toBe(0);
  });

  it("counts the staff past it", () => {
    expect(staffOverAllowance(40, 43)).toBe(3);
  });

  it("is 0 when no allowance is set", () => {
    expect(staffOverAllowance(null, 400)).toBe(0);
  });
});

describe("serviceTypeLabel", () => {
  it("names a type, says when none is set, and never hides an unknown one", () => {
    expect(serviceTypeLabel("care_home")).toBe("Care home");
    expect(serviceTypeLabel(null)).toBe("Not set");
    expect(serviceTypeLabel("hospice")).toBe("hospice");
  });
});
