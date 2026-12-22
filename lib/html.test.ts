import { htmlToPlainText } from "./html";

describe("htmlToPlainText", () => {
  it("returns an empty string for missing input", () => {
    expect(htmlToPlainText("")).toBe("");
    expect(htmlToPlainText(undefined)).toBe("");
    expect(htmlToPlainText(null)).toBe("");
  });

  it("drops tags but keeps their text", () => {
    expect(htmlToPlainText("<p>Hello <b>world</b></p>")).toBe("Hello world");
  });

  it("turns breaks and paragraphs into newlines", () => {
    expect(htmlToPlainText("One<br/>Two<p>Three</p>")).toBe("One\nTwo\n\nThree");
  });

  it("drops scripts and styles entirely", () => {
    expect(htmlToPlainText('<p>Safe</p><script>alert("xss")</script><style>p{color:red}</style>')).toBe("Safe");
  });

  it("strips event handlers and tags that could execute", () => {
    expect(htmlToPlainText('<img src="x" onerror="alert(1)">Text')).toBe("Text");
  });

  it("decodes named and numeric entities", () => {
    expect(htmlToPlainText("Tom &amp; Jerry&mdash;it&#39;s &quot;fun&quot;&#10;next")).toBe(
      'Tom & Jerry—it\'s "fun"\nnext'
    );
  });

  it("renders list items with a bullet", () => {
    expect(htmlToPlainText("<ul><li>A</li><li>B</li></ul>")).toBe("• A\n\n• B");
  });
});
