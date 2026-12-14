import { describe, expect, it, vi } from 'vitest'
import {
  attachWindowNavigationGuards,
  resolveExternalOpenUrl,
  shouldAllowInAppNavigation,
  type AppNavigationPolicy,
  type NavigationWebContentsLike
} from '../src/main/navigation'

const DEV_POLICY: AppNavigationPolicy = {
  devRendererUrl: 'http://localhost:5173',
  prodIndexFileUrl: 'file:///app/out/renderer/index.html',
  platform: 'darwin'
}

const PROD_POLICY: AppNavigationPolicy = {
  prodIndexFileUrl: 'file:///app/out/renderer/index.html',
  platform: 'darwin'
}

function createFakeWebContents(): {
  webContents: NavigationWebContentsLike
  triggerWindowOpen: (url: string) => { action: 'deny' }
  triggerNavigate: (eventName: 'will-navigate' | 'will-redirect', url: string) => boolean
} {
  let openHandler: ((details: { url: string }) => { action: 'deny' }) | null = null
  const listeners = new Map<
    'will-navigate' | 'will-redirect',
    Array<(event: { preventDefault: () => void }, url: string) => void>
  >()

  const webContents: NavigationWebContentsLike = {
    setWindowOpenHandler: (handler) => {
      openHandler = handler
    },
    on: (event, listener) => {
      const list = listeners.get(event) ?? []
      list.push(listener)
      listeners.set(event, list)
    }
  }

  return {
    webContents,
    triggerWindowOpen: (url) => {
      if (!openHandler) throw new Error('window open handler not registered')
      return openHandler({ url })
    },
    triggerNavigate: (eventName, url) => {
      let prevented = false
      const event = {
        preventDefault: () => {
          prevented = true
        }
      }
      for (const listener of listeners.get(eventName) ?? []) {
        listener(event, url)
      }
      return prevented
    }
  }
}

describe('main window navigation guards', () => {
  it('allows dev-server reloads and hash navigations in-app without popping open the browser', () => {
    const openExternal = vi.fn()
    const fake = createFakeWebContents()
    attachWindowNavigationGuards(fake.webContents, DEV_POLICY, openExternal)

    expect(fake.triggerNavigate('will-navigate', 'http://localhost:5173/')).toBe(false)
    expect(fake.triggerNavigate('will-navigate', 'http://localhost:5173/#/weekly-report')).toBe(
      false
    )
    expect(fake.triggerNavigate('will-navigate', 'http://localhost:5173/?hmr=1#/settings')).toBe(
      false
    )
    expect(fake.triggerNavigate('will-navigate', 'http://localhost:5173/index.html')).toBe(false)
    expect(fake.triggerNavigate('will-redirect', 'http://localhost:5173/')).toBe(false)
    expect(openExternal).not.toHaveBeenCalled()
  })

  it('blocks external or stray navigations on will-navigate without opening the system browser', () => {
    const openExternal = vi.fn()
    const fake = createFakeWebContents()
    attachWindowNavigationGuards(fake.webContents, DEV_POLICY, openExternal)

    expect(fake.triggerNavigate('will-navigate', 'https://github.com/bosens-China/GitFeed')).toBe(
      true
    )
    expect(fake.triggerNavigate('will-navigate', 'http://localhost:5173/stray-relative-path')).toBe(
      true
    )
    expect(fake.triggerNavigate('will-navigate', 'file:///Users/test/dropped.pdf')).toBe(true)
    expect(fake.triggerNavigate('will-redirect', 'https://example.com')).toBe(true)
    expect(openExternal).not.toHaveBeenCalled()
  })

  it('allows only exact renderer index.html reloads in production and blocks dropped local files', () => {
    expect(
      shouldAllowInAppNavigation('file:///app/out/renderer/index.html#/settings', PROD_POLICY)
    ).toBe(true)
    expect(shouldAllowInAppNavigation('file:///Users/test/secret.txt', PROD_POLICY)).toBe(false)
    expect(shouldAllowInAppNavigation('https://github.com/bosens-China/GitFeed', PROD_POLICY)).toBe(
      false
    )

    const winPolicy: AppNavigationPolicy = {
      prodIndexFileUrl: 'file:///C:/Program%20Files/GitFeed/resources/app/renderer/index.html',
      platform: 'win32'
    }
    expect(
      shouldAllowInAppNavigation(
        'file:///c:/Program%20Files/GitFeed/resources/app/renderer/index.html#/weekly-report',
        winPolicy
      )
    ).toBe(true)
  })

  it('opens explicit external target="_blank" web URLs via shell.openExternal but blocks dev-server self URLs', () => {
    const openExternal = vi.fn()
    const fake = createFakeWebContents()
    attachWindowNavigationGuards(fake.webContents, DEV_POLICY, openExternal)

    expect(fake.triggerWindowOpen('http://localhost:5173/#/settings')).toEqual({ action: 'deny' })
    expect(fake.triggerWindowOpen('file:///etc/passwd')).toEqual({ action: 'deny' })
    expect(fake.triggerWindowOpen('javascript:alert(1)')).toEqual({ action: 'deny' })
    expect(openExternal).not.toHaveBeenCalled()

    expect(fake.triggerWindowOpen('https://github.com/bosens-China/GitFeed')).toEqual({
      action: 'deny'
    })
    expect(openExternal).toHaveBeenCalledTimes(1)
    expect(openExternal).toHaveBeenCalledWith('https://github.com/bosens-China/GitFeed')
  })

  it('rejects malformed URLs safely', () => {
    expect(shouldAllowInAppNavigation('not a url', DEV_POLICY)).toBe(false)
    expect(resolveExternalOpenUrl('not a url', DEV_POLICY)).toBeNull()
  })
})
