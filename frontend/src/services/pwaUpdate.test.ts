import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { checkForAppUpdates, isCheckingUpdate, hasUpdateReady, setSwRegistrationForTest } from './pwaUpdate'
import * as buildInfo from './buildInfo'

describe('pwaUpdate service with /version.json check', () => {
  beforeEach(() => {
    isCheckingUpdate.value = false
    hasUpdateReady.value = false
    setSwRegistrationForTest(null)
    vi.restoreAllMocks()
  })

  afterEach(() => {
    setSwRegistrationForTest(null)
    vi.restoreAllMocks()
  })

  it('returns offline_or_failed when browser is offline', async () => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    const result = await checkForAppUpdates()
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

    const result = await checkForAppUpdates()
    expect(result).toBe('up_to_date')
    expect(isCheckingUpdate.value).toBe(false)
    expect(hasUpdateReady.value).toBe(false)
  })

  it('returns updated and marks hasUpdateReady when remote version is newer/different', async () => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    vi.spyOn(buildInfo, 'buildTime').mockReturnValue('2026-08-24T19:00:00.000Z')

    const mockUpdate = vi.fn()
    setSwRegistrationForTest({
      update: mockUpdate,
    } as unknown as ServiceWorkerRegistration)

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: '2026-08-24T20:00:00.000Z' }),
    } as Response)

    const result = await checkForAppUpdates()
    expect(result).toBe('updated')
    expect(isCheckingUpdate.value).toBe(false)
    expect(hasUpdateReady.value).toBe(true)
    expect(mockUpdate).toHaveBeenCalled()
  })
})
