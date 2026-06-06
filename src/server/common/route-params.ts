export async function routeParams<T>(context: { params: T | Promise<T> }) {
  return context.params instanceof Promise ? context.params : Promise.resolve(context.params)
}
