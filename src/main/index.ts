import { app, Menu, shell, BrowserWindow } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { IpcChannels } from '@shared/ipc'
import { registerIpcHandlers } from './ipc'
import {
  checkHolidayUpdatesIfDue,
  checkHolidayUpdatesIfEnabled,
  subscribeHolidayUpdates
} from './holidays'

const HOLIDAY_POLL_INTERVAL_MS = 6 * 60 * 60 * 1000
let holidayTimer: NodeJS.Timeout | null = null
let lastObservedYear = new Date().getFullYear()

function runHolidayAutoCheck(): void {
  void checkHolidayUpdatesIfEnabled().catch((error) => {
    console.warn('节假日自动检查失败', error)
  })
}

function runHolidayDueCheck(): void {
  const currentYear = new Date().getFullYear()
  if (currentYear !== lastObservedYear) {
    lastObservedYear = currentYear
    runHolidayAutoCheck()
    return
  }
  void checkHolidayUpdatesIfDue().catch((error) => {
    console.warn('节假日定期检查失败', error)
  })
}

function startHolidayAutoCheckSchedule(): void {
  if (holidayTimer) clearInterval(holidayTimer)
  holidayTimer = setInterval(runHolidayDueCheck, HOLIDAY_POLL_INTERVAL_MS)
}

function openExternalWebUrl(value: string): void {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      void shell.openExternal(url.toString())
    }
  } catch {
    // Ignore malformed and non-web URLs from renderer content.
  }
}

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    title: 'GitFeed',
    ...(process.platform === 'linux' ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.on('focus', () => {
    runHolidayDueCheck()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    openExternalWebUrl(details.url)
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    event.preventDefault()
    openExternalWebUrl(url)
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.yliu.gitfeed')
  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  // Windows/Linux：去掉默认 File/Edit 菜单栏；macOS 保留系统菜单以支持常见快捷键
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
  }

  registerIpcHandlers()
  const unsubscribeHolidayUpdates = subscribeHolidayUpdates(() => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send(IpcChannels.holidaysUpdated)
      }
    }
  })
  createWindow()
  runHolidayAutoCheck()
  startHolidayAutoCheckSchedule()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
      runHolidayAutoCheck()
    } else {
      runHolidayDueCheck()
    }
  })

  app.on('before-quit', () => {
    unsubscribeHolidayUpdates()
    if (holidayTimer) {
      clearInterval(holidayTimer)
      holidayTimer = null
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
