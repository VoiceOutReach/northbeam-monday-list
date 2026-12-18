import { describe, expect, it } from "vitest";
import { dayMonth, listMonday, pilotWeek } from "@/lib/dates";
import { places, roleInScope } from "@/lib/geo";
import { protectedUntil } from "@/lib/protected";
import { keywordBaseline, mightBeMlOrData, normalizeTitle } from "@/lib/classify";

const d = (s: string) => new Date(`${s}T07:00:00Z`);

describe("pilot weeks (term starts Thu 3 Dec 2026)", () => {
  it("numbers weeks from the term start", () => {
    expect(pilotWeek(d("2026-12-03"))).toBe(1);
    expect(pilotWeek(d("2026-12-14"))).toBe(2);
    expect(pilotWeek(d("2026-12-17"))).toBe(3);
    expect(pilotWeek(d("2026-12-21"))).toBe(3);
    expect(pilotWeek(d("2026-12-24"))).toBe(4);
  });
  it("a list is for the coming Monday", () => {
    expect(listMonday(d("2026-12-17"))).toBe("2026-12-21");
    expect(listMonday(d("2026-12-21"))).toBe("2026-12-21");
    expect(listMonday(d("2026-12-20"))).toBe("2026-12-21");
  });
  it("an old date from last year carries its year, so it can't read as a date to come", () => {
    expect(dayMonth(d("2025-12-19"), d("2026-12-18"))).toBe("19 December 2025");
    expect(dayMonth(d("2026-02-20"), d("2026-12-18"))).toBe("20 February");
    expect(dayMonth(d("2026-12-20"), d("2027-01-05"))).toBe("20 December");
  });
});

describe("geography: UK first, New York and Boston only from week 3", () => {
  it("London and Manchester always count", () => {
    expect(roleInScope("London, UK", "London", 1)).toBe(true);
    expect(roleInScope("Manchester", null, 1)).toBe(true);
    expect(roleInScope("Remote - United Kingdom", "London", 1)).toBe(true);
  });
  it("New York and Boston wait for week 3", () => {
    expect(roleInScope("New York, NY", "New York", 2)).toBe(false);
    expect(roleInScope("New York, NY", "New York", 3)).toBe(true);
    expect(roleInScope("Boston, MA", "Boston", 3)).toBe(true);
  });
  it("everywhere else is out", () => {
    expect(roleInScope("San Francisco, CA", "London", 3)).toBe(false);
    expect(roleInScope("Cambridge, UK", "Cambridge", 3)).toBe(false);
    expect(roleInScope("Remote, Europe", "London", 3)).toBe(false);
    expect(roleInScope("Berlin", "London", 3)).toBe(false);
  });
  it("a fully remote role follows the company's city", () => {
    expect(roleInScope("Remote", "London", 1)).toBe(true);
    expect(roleInScope("Remote", "Austin", 3)).toBe(false);
  });
  it("a remote role tied to a place outside scope stays out, whatever the company's city", () => {
    expect(roleInScope("San Francisco (Remote)", "Boston", 3)).toBe(false);
    expect(roleInScope("Tokyo, Japan (Remote)", "London", 3)).toBe(false);
    expect(roleInScope("Texas (Remote)", "New York", 3)).toBe(false);
    expect(roleInScope("New York City (Remote)", "New York", 3)).toBe(true);
    expect(roleInScope("Remote (UK)", "London", 1)).toBe(true);
  });
  it("reads several places in one location string", () => {
    expect(places("London or New York")).toEqual(expect.arrayContaining(["london", "new_york"]));
  });
});

describe("protected clients: 12 months after the last fee", () => {
  const clients = [
    { name: "Orbit Freight", lastFeeDate: "2026-03-01" },
    { name: "Copperline", lastFeeDate: "2026-06-01" },
    { name: "Halden Bank", lastFeeDate: "2025-09-01" },
  ];
  it("blocks Orbit Freight until March 2027 and Copperline until June 2027", () => {
    expect(protectedUntil("Orbit Freight", clients, d("2026-12-17"))).toBe("2027-03-01");
    expect(protectedUntil("Orbit Freight Ltd", clients, d("2026-12-17"))).toBe("2027-03-01");
    expect(protectedUntil("Copperline", clients, d("2026-12-17"))).toBe("2027-06-01");
  });
  it("Halden Bank is clear again", () => {
    expect(protectedUntil("Halden Bank", clients, d("2026-12-17"))).toBeNull();
  });
  it("unblocks on the anniversary", () => {
    expect(protectedUntil("Orbit Freight", clients, d("2027-03-01"))).toBeNull();
  });
});

describe("titles and the keyword baseline", () => {
  it("normalises titles so reposts match", () => {
    expect(normalizeTitle("Applied ML Engineer, Knowledge Graph - London")).toBe("applied ml engineer knowledge graph");
    expect(normalizeTitle("Senior Machine Learning Engineer (Remote)")).toBe("senior machine learning engineer");
  });
  it("baseline follows the brief's keyword rule", () => {
    expect(keywordBaseline("Senior Machine Learning Engineer").placeable).toBe(true);
    expect(keywordBaseline("Staff ML Platform Engineer").placeable).toBe(true);
    expect(keywordBaseline("Senior Data Engineer").placeable).toBe(true);
    expect(keywordBaseline("Machine Learning Engineer").placeable).toBe(false);
    expect(keywordBaseline("Head of Machine Learning").placeable).toBe(false);
    expect(keywordBaseline("Senior MLE").placeable).toBe(false);
  });
  it("only possible ML or data titles go to the model", () => {
    expect(mightBeMlOrData("Senior MLE, Ranking")).toBe(true);
    expect(mightBeMlOrData("Data Engineer")).toBe(true);
    expect(mightBeMlOrData("Senior Backend Engineer")).toBe(false);
    expect(mightBeMlOrData("Account Executive")).toBe(false);
  });
});
