import { describe, expect, it } from "vitest";
import { attachmentHeaders } from "./attachment-headers";

const base = { size: 1234 };

describe("attachmentHeaders", () => {
  it("serves models as a forced download with a neutral content type", () => {
    const h = attachmentHeaders({ ...base, filename: "bracket.stl", mime: "model/stl", kind: "model" });
    expect(h["Content-Type"]).toBe("application/octet-stream");
    expect(h["Content-Disposition"]).toMatch(/^attachment;/);
    expect(h["Content-Disposition"]).toContain('filename="bracket.stl"');
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Content-Length"]).toBe("1234");
  });

  it("serves raster images inline with their own type", () => {
    const h = attachmentHeaders({ ...base, filename: "photo.png", mime: "image/png", kind: "image" });
    expect(h["Content-Type"]).toBe("image/png");
    expect(h["Content-Disposition"]).toMatch(/^inline;/);
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
  });

  it("forces download for any image-kind row whose mime is not a safe raster type", () => {
    const h = attachmentHeaders({ ...base, filename: "x.svg", mime: "image/svg+xml", kind: "image" });
    expect(h["Content-Disposition"]).toMatch(/^attachment;/);
    expect(h["Content-Type"]).toBe("application/octet-stream");
  });

  it("encodes quotes, newlines and non-ASCII in the filename so the header cannot be split", () => {
    const h = attachmentHeaders({ ...base, filename: 'a"b\r\nSet-Cookie: x=1ü.stl', mime: "model/stl", kind: "model" });
    expect(h["Content-Disposition"]).not.toMatch(/[\r\n]/);
    expect(h["Content-Disposition"]).not.toContain('a"b');
    expect(h["Content-Disposition"]).toContain("filename*=UTF-8''");
    expect(h["Content-Disposition"]).toContain("%C3%BC");
  });

  it("locks down the response with a sandboxing CSP and private caching", () => {
    const h = attachmentHeaders({ ...base, filename: "a.stl", mime: "model/stl", kind: "model" });
    expect(h["Content-Security-Policy"]).toContain("sandbox");
    expect(h["Cache-Control"]).toMatch(/^private/);
  });

  it("serves thumbnails as inline webp", () => {
    const h = attachmentHeaders({ size: 99, filename: "photo.png", mime: "image/webp", kind: "image" });
    expect(h["Content-Type"]).toBe("image/webp");
    expect(h["Content-Disposition"]).toMatch(/^inline;/);
  });
});
