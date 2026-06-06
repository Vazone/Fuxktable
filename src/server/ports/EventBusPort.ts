export type Unsubscribe = () => Promise<void> | void

export interface EventBusPort {
  publish<T>(topic: string, event: T): Promise<void>
  subscribe<T>(topic: string, handler: (event: T) => Promise<void> | void): Promise<Unsubscribe>
}
