export function acquireSingleInstance(app: {
  requestSingleInstanceLock(): boolean
  quit(): void
  on(event: 'second-instance', listener: () => void): unknown
}, focus: () => void): boolean {
  if (!app.requestSingleInstanceLock()) { app.quit(); return false }
  app.on('second-instance',focus)
  return true
}
