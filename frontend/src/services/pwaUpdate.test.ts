import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { checkForAppUpdates, isCheckingUpdate, hasUpdateReady, setSwRegistrationForTest } from './pwaUpdate'

describe('pwaUpdate service', () => {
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

  it('returns offline_or_failed when no service worker registration', async () => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        getRegistration: vi.fn().mockResolvedValue(null),
      },
      configurable: true,
    })
    const result = await checkForAppUpdates()
    expect(result).toBe('offline_or_failed')
    expect(isCheckingUpdate.value).toBe(false)
  })

  it('returns up_to_date when registration updates with no new installing worker', async () => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    const mockUpdate = vi.fn().mockResolvedValue({
      installing: null,
      waiting: null,
    })
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        getRegistration: vi.fn().mockResolvedValue({
          update: mockUpdate,
        }),
      },
      configurable: true,
    })

    const result = await checkForAppUpdates()
    expect(mockUpdate).toHaveBeenCalled()
    expect(result).toBe('up_to_date')
    expect(isCheckingUpdate.value).toBe(false)
    expect(hasUpdateReady.value).toBe(false)
  })

  it('returns updated and marks updateReady when installing worker is found', async () => {
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    const mockUpdate = vi.fn().mockResolvedValue({
      installing: { state: 'installing' },
      waiting: null,
    })
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        getRegistration: vi.fn().mockResolvedValue({
          update: mockUpdate,
        }),
      },
      configurable: true,
    })

    const result = await checkForAppUpdates()
    expect(mockUpdate).toHaveBeenCalled()
    expect(result).toBe('updated')
    expect(isCheckingUpdate.value).toBe(false)
    expect(hasUpdateReady.value).toBe(true)
  })
})
