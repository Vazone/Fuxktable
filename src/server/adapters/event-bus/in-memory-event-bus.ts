import type { EventBusPort, Unsubscribe } from "@/server/ports/EventBusPort"

type Handler = (event: unknown) => Promise<void> | void

export class InMemoryEventBus implements EventBusPort {
  private readonly handlers = new Map<string, Set<Handler>>()

  async publish<T>(topic: string, event: T): Promise<void> {
    const topicHandlers = this.handlers.get(topic)
    if (!topicHandlers) return
    await Promise.all([...topicHandlers].map((handler) => handler(event)))
  }

  async subscribe<T>(topic: string, handler: (event: T) => Promise<void> | void): Promise<Unsubscribe> {
    const topicHandlers = this.handlers.get(topic) ?? new Set<Handler>()
    topicHandlers.add(handler as Handler)
    this.handlers.set(topic, topicHandlers)
    return () => {
      topicHandlers.delete(handler as Handler)
    }
  }
}
