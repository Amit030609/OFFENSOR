import { describe, it, expect, vi } from "vitest";
import { EventBus, type DomainEvent } from "../src/events.js";

function evt(type: string): DomainEvent {
  return { id: "evt_1", orgId: "org_a", type, payload: {}, occurredAt: new Date().toISOString() };
}

describe("EventBus", () => {
  it("delivers to subscribers of the matching type only", async () => {
    const bus = new EventBus();
    const a = vi.fn();
    const b = vi.fn();
    bus.subscribe("assessment.started", a);
    bus.subscribe("assessment.finished", b);
    await bus.publish(evt("assessment.started"));
    expect(a).toHaveBeenCalledOnce();
    expect(b).not.toHaveBeenCalled();
  });

  it("delivers to multiple handlers of the same type", async () => {
    const bus = new EventBus();
    const a = vi.fn();
    const b = vi.fn();
    bus.subscribe("x", a);
    bus.subscribe("x", b);
    await bus.publish(evt("x"));
    expect(a).toHaveBeenCalledOnce();
    expect(b).toHaveBeenCalledOnce();
  });

  it("isolates a throwing handler and reports via onError without blocking siblings", async () => {
    const bus = new EventBus();
    const onError = vi.fn();
    bus.onError(onError);
    const good = vi.fn();
    bus.subscribe("x", () => {
      throw new Error("handler boom");
    });
    bus.subscribe("x", good);
    await expect(bus.publish(evt("x"))).resolves.toBeUndefined();
    expect(good).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledOnce();
  });

  it("unsubscribe stops further delivery", async () => {
    const bus = new EventBus();
    const h = vi.fn();
    const off = bus.subscribe("x", h);
    off();
    await bus.publish(evt("x"));
    expect(h).not.toHaveBeenCalled();
  });

  it("publishing an unsubscribed type is a no-op", async () => {
    const bus = new EventBus();
    await expect(bus.publish(evt("nobody-listening"))).resolves.toBeUndefined();
  });
});
