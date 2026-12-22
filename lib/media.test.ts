import { isAllowedMediaUrl } from "./media";

describe("isAllowedMediaUrl", () => {
  it("allows https BGG image URLs", () => {
    expect(isAllowedMediaUrl("https://cf.geekdo-images.com/abc/pic1.jpg")).toBe(true);
  });

  it("blocks other hosts", () => {
    expect(isAllowedMediaUrl("https://example.com/pic.jpg")).toBe(false);
    expect(isAllowedMediaUrl("https://cf.geekdo-images.com.evil.test/pic.jpg")).toBe(false);
  });

  it("blocks internal addresses", () => {
    expect(isAllowedMediaUrl("http://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isAllowedMediaUrl("http://localhost:3000/api/secret")).toBe(false);
  });

  it("blocks non-https schemes", () => {
    expect(isAllowedMediaUrl("http://cf.geekdo-images.com/pic.jpg")).toBe(false);
    expect(isAllowedMediaUrl("file:///etc/passwd")).toBe(false);
  });

  it("rejects malformed URLs", () => {
    expect(isAllowedMediaUrl("not a url")).toBe(false);
    expect(isAllowedMediaUrl("")).toBe(false);
  });
});
