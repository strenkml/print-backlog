// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_UPLOAD_BYTES, uploadFile, uploadFiles } from "./upload";

afterEach(() => vi.unstubAllGlobals());

const file = (name: string, size = 3) => new File([new Uint8Array(size)], name);

describe("uploadFile", () => {
  it("posts the file as multipart form data to the print's attachments endpoint", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await uploadFile("p-1", file("a.stl"));
    expect(res).toEqual({ ok: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/prints/p-1/attachments");
    expect(init.method).toBe("POST");
    expect((init.body as FormData).get("file")).toBeInstanceOf(File);
  });

  it("returns the server's message on failure", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Unsupported file type.", { status: 400 })));
    expect(await uploadFile("p", file("a.svg"))).toEqual({ ok: false, error: "Unsupported file type." });
  });

  it("explains a 413 even if the body is empty", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 413 })));
    const res = await uploadFile("p", file("a.stl"));
    expect(res).toMatchObject({ ok: false });
    expect((res as { error: string }).error).toMatch(/too large|50 MB/i);
  });

  it("does not call the network for a file that is over the limit", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const big = { name: "big.stl", size: MAX_UPLOAD_BYTES + 1 } as File;
    const res = await uploadFile("p", big);
    expect(res).toMatchObject({ ok: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns an error instead of throwing when the network fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("network"); }));
    expect(await uploadFile("p", file("a.stl"))).toMatchObject({ ok: false });
  });
});

describe("uploadFiles", () => {
  it("uploads each file and returns one message per failure, prefixed with the file name", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: string, init: RequestInit) => {
        const f = (init.body as FormData).get("file") as File;
        return f.name === "bad.svg" ? new Response("Unsupported file type.", { status: 400 }) : new Response("{}", { status: 201 });
      }),
    );
    const errors = await uploadFiles("p", [file("a.stl"), file("bad.svg"), file("b.png")]);
    expect(errors).toEqual(["bad.svg: Unsupported file type."]);
  });
});
