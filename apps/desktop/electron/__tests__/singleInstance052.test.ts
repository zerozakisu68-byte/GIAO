// @vitest-environment node
import { EventEmitter } from 'node:events'
import { expect,test,vi } from 'vitest'
import { acquireSingleInstance } from '../singleInstance'
test('secondary startup exits without becoming the data owner; primary startup handles future launches',()=>{
  const secondary={requestSingleInstanceLock:vi.fn(()=>false),quit:vi.fn(),on:vi.fn()},focus=vi.fn()
  expect(acquireSingleInstance(secondary,focus)).toBe(false)
  expect(secondary.quit).toHaveBeenCalledOnce();expect(secondary.on).not.toHaveBeenCalled()
  const primary=Object.assign(new EventEmitter(),{requestSingleInstanceLock:()=>true,quit:vi.fn()})
  expect(acquireSingleInstance(primary,focus)).toBe(true)
  primary.emit('second-instance');expect(focus).toHaveBeenCalledOnce()
  expect(primary.quit).not.toHaveBeenCalled()
})
