// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NotificationDTO } from "@/server/notify/types";
import { NotificationBell } from "./bell";

const markReadAction = vi.fn<(ids: string[] | "all") => Promise<{ ok: true; data: undefined }>>(async () => ({ ok: true, data: undefined }));
vi.mock("@/app/(app)/actions", () => ({ markReadAction: (ids: string[] | "all") => markReadAction(ids) }));

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  onmessage: ((e: { data: string }) => void) | null = null;
  closed = false;
  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }
  close() {
    this.closed = true;
  }
  emit(dto: NotificationDTO) {
    this.onmessage?.({ data: JSON.stringify(dto) });
  }
}

beforeEach(() => {
  FakeEventSource.instances = [];
  markReadAction.mockClear();
  vi.stubGlobal("EventSource", FakeEventSource);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const n = (id: string, over: Partial<NotificationDTO> = {}): NotificationDTO => ({
  id,
  eventId: `e${id}`,
  printId: `p${id}`,
  printTitle: `Print ${id}`,
  type: "created",
  actorName: "dad",
  summary: `dad added "Print ${id}"`,
  createdAt: "2026-12-18T10:00:00.000Z",
  readAt: null,
  ...over,
});

describe("NotificationBell", () => {
  it("shows the unread count on the button and a summary line per notification when opened", async () => {
    const user = userEvent.setup();
    render(<NotificationBell initial={[n("1"), n("2", { readAt: "2026-12-18T11:00:00.000Z" })]} initialUnread={1} />);
    const button = screen.getByRole("button", { name: "Notifications, 1 unread" });
    expect(screen.queryByText('dad added "Print 1"')).toBeNull();
    await user.click(button);
    const link = screen.getByRole("link", { name: /dad added "Print 1"/ });
    expect(link).toHaveAttribute("href", "/prints/p1");
    expect(screen.getByRole("link", { name: /dad added "Print 2"/ })).toBeInTheDocument();
  });

  it("says so when there is nothing", async () => {
    const user = userEvent.setup();
    render(<NotificationBell initial={[]} initialUnread={0} />);
    await user.click(screen.getByRole("button", { name: "Notifications" }));
    expect(screen.getByText("No notifications yet.")).toBeInTheDocument();
  });

  it("adds a live notification from the event stream and bumps the count", async () => {
    render(<NotificationBell initial={[]} initialUnread={0} />);
    expect(FakeEventSource.instances[0].url).toBe("/api/events");
    act(() => FakeEventSource.instances[0].emit(n("9")));
    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /Notifications/ }));
    expect(screen.getByText('dad added "Print 9"')).toBeInTheDocument();
  });

  it("ignores a repeated delivery of the same notification and malformed frames", () => {
    render(<NotificationBell initial={[]} initialUnread={0} />);
    const es = FakeEventSource.instances[0];
    act(() => {
      es.emit(n("9"));
      es.emit(n("9"));
      es.onmessage?.({ data: "not json" });
    });
    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument();
  });

  it("marks everything read", async () => {
    const user = userEvent.setup();
    render(<NotificationBell initial={[n("1"), n("2")]} initialUnread={2} />);
    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    await user.click(screen.getByRole("button", { name: "Mark all read" }));
    await waitFor(() => expect(markReadAction).toHaveBeenCalledWith("all"));
    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
  });

  it("marks one read when you follow it", async () => {
    const user = userEvent.setup();
    render(<NotificationBell initial={[n("1"), n("2")]} initialUnread={2} />);
    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    await user.click(screen.getByRole("link", { name: /Print 1/ }));
    await waitFor(() => expect(markReadAction).toHaveBeenCalledWith(["1"]));
    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument();
  });

  it("closes the event stream on unmount", () => {
    const { unmount } = render(<NotificationBell initial={[]} initialUnread={0} />);
    unmount();
    expect(FakeEventSource.instances[0].closed).toBe(true);
  });

  it("closes the panel on Escape", async () => {
    const user = userEvent.setup();
    render(<NotificationBell initial={[n("1")]} initialUnread={1} />);
    await user.click(screen.getByRole("button", { name: /Notifications/ }));
    await user.keyboard("{Escape}");
    expect(screen.queryByText('dad added "Print 1"')).toBeNull();
  });
});
