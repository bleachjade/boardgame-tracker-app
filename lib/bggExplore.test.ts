import { getWeekStart, normalizeHotness, normalizeTrend } from "./bggExplore";

describe("getWeekStart", () => {
  it("returns the Monday for a given week offset", () => {
    expect(getWeekStart(0, new Date("2026-11-30T12:00:00Z"))).toBe("2026-11-30");
    expect(getWeekStart(14, new Date("2026-11-30T12:00:00Z"))).toBe("2026-11-16");
  });
});

describe("normalizeHotness", () => {
  it("maps the Geekdo hotness response to compact cards", () => {
    expect(normalizeHotness({
      items: [{
        objectid: 342942,
        name: "Ark Nova",
        imageurl: "https://cf.geekdo-images.com/tiny.jpg",
        images: { square100: { "src@2x": "https://cf.geekdo-images.com/square100@2x.jpg" } },
        yearpublished: 2021,
        delta: -1,
        description: "<p>A game about <b>zoos</b>.</p>",
      }],
    })).toEqual([{
      id: "342942",
      name: "Ark Nova",
      image: "https://cf.geekdo-images.com/square100@2x.jpg",
      year: "2021",
      rank: 1,
      delta: -1,
      description: "A game about zoos.",
      href: null,
      label: null,
      appearances: null,
    }]);
  });

  it("keeps every item so the API can paginate", () => {
    const items = Array.from({ length: 20 }, (_, index) => ({ objectid: index + 1, name: `Game ${index + 1}` }));
    expect(normalizeHotness({ items })).toHaveLength(20);
  });
});

describe("normalizeTrend", () => {
  it("keeps only thing items and reads their year from descriptors", () => {
    expect(normalizeTrend({
      items: [
        { id: 9, rank: 2, delta: 3, appearances: 12, item: { type: "thing", id: 199792, name: "Azul", href: "/boardgame/199792/azul", label: "Board Game", descriptors: [{ name: "yearpublished", displayValue: "2017" }], imageSets: { square100: { src: "https://cf.geekdo-images.com/azul.jpg" } } } },
        { id: 10, rank: 3, item: { type: "thingy", id: 123, name: "Skip me" } },
      ],
    })).toEqual([{
      id: "199792",
      name: "Azul",
      image: "https://cf.geekdo-images.com/azul.jpg",
      year: "2017",
      rank: 2,
      delta: 3,
      description: null,
      href: "/boardgame/199792/azul",
      label: "Board Game",
      appearances: 12,
    }]);
  });
});
