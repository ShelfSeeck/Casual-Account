import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  checkForAppUpdates,
  isCheckingUpdate,
  hasUpdateReady,
  setSwRegistrationForTest,
  setUpdateSwFnForTest,
} from './pwaUpdate'
import * as buildInfo from './buildInfo'

describe('pwaUpdate service with /version.json check and auto reload', () => {
  beforeEach(() => {
    isCheckingUpdate.value = false
    hasUpdateReady.value = false
    setSwRegistrationForTest(null)
    setUpdateSwFnForTest(null)
    vi.restoreAllMocks()
  })

  afterEach(() => {
    setSwRegistrationForTest(null)
    setUpdateSwFnForTest(null)
    vi.restoreAllMocks()
  })

  it('returns offline_or_failed when browser is offline', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    const result = await checkForAppUpdates({ autoReloadOnUpdate: false })
    expect(result).toBe('offline_or_failed')
    expect(isCheckingUpdate.value).toBe(false)
  })

  it('returns up_to_date when remote version matches local build time', async () => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    vi.spyOn(buildInfo, 'buildTime').mockReturnValue('2026-08-24T19:00:00.000Z')

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: '2026-08-24T19:00:00.000Z' }),
    } as Response)

    const result = await checkForAppUpdates({ autoReloadOnUpdate: false })
    expect(result).toBe('up_to_date')
    expect(isCheckingUpdate.value).toBe(false)
    expect(hasUpdateReady.value).toBe(false)
  })

  it('returns updated and invokes updateSW when remote version is newer', async () => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    vi.spyOn(buildInfo, 'buildTime').mockReturnValue('2026-08-24T19:00:00.000Z')

    const mockUpdateFn = vi.fn().mockResolvedValue(undefined)
    setUpdateSwFnForTest(mockUpdateFn)

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: '2026-08-24T20:00:00.000Z' }),
    } as Response)

    const result = await checkForAppUpdates({ autoReloadOnUpdate: false })
    expect(result).toBe('updated')
    expect(isCheckingUpdate.value).toBe(false)
    expect(hasUpdateReady.value).toBe(true)
    expect(mockUpdateFn).toHaveBeenCalledWith(false)
  })
})
