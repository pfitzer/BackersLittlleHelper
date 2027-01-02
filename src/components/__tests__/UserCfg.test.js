import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import i18n from '../../i18n'
import UserCfg from '../UserCfg.vue'

vi.mock('@tauri-apps/plugin-fs', () => ({
  BaseDirectory: { AppData: 0 },
  exists: vi.fn(),
  readTextFile: vi.fn(),
  writeTextFile: vi.fn(),
  copyFile: vi.fn()
}))

import { exists, readTextFile, writeTextFile, copyFile } from '@tauri-apps/plugin-fs'

const CFG_PATH = 'C:\\RSI\\StarCitizen\\LIVE\\USER.cfg'

function mockFiles({ cfg } = {}) {
  exists.mockImplementation(async (path) => path === 'settings.json' || (path === CFG_PATH && cfg !== undefined))
  readTextFile.mockImplementation(async (path) => {
    if (path === 'settings.json') {
      return JSON.stringify({ installationDirectory: 'C:\\RSI', backupDirectory: 'C:\\backup' })
    }
    return cfg
  })
}

async function mountComponent() {
  const wrapper = mount(UserCfg, { global: { plugins: [i18n] } })
  await flushPromises()
  return wrapper
}

describe('UserCfg', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    writeTextFile.mockResolvedValue()
    copyFile.mockResolvedValue()
  })

  it('derives the USER.cfg path from the installation directory', async () => {
    mockFiles({ cfg: '' })
    const wrapper = await mountComponent()

    expect(wrapper.vm.filePath).toBe(CFG_PATH)
  })

  it('shows a hint when no installation directory is configured', async () => {
    exists.mockResolvedValue(false)
    const wrapper = await mountComponent()

    expect(wrapper.vm.filePath).toBe('')
    expect(wrapper.text()).toContain(i18n.global.t('userCfg.noInstallDir'))
  })

  it('loads existing values into the form', async () => {
    mockFiles({ cfg: 'sys_maxFps = 144\nr_ssdo = 3\n' })
    const wrapper = await mountComponent()

    expect(wrapper.vm.form['sys_maxFps']).toEqual({ enabled: true, value: '144' })
    expect(wrapper.vm.form['r_VSync'].enabled).toBe(false)
    expect(wrapper.text()).toContain('1')
  })

  it('saves changes, keeps other lines and backs up the existing file first', async () => {
    mockFiles({ cfg: '-- mine\nsys_maxFps = 144\nr_ssdo = 3\n' })
    const wrapper = await mountComponent()

    wrapper.vm.form['sys_maxFps'].value = '120'
    wrapper.vm.form['r_VSync'] = { enabled: true, value: '0' }
    await wrapper.vm.save()

    expect(copyFile).toHaveBeenCalledTimes(1)
    expect(copyFile.mock.calls[0][0]).toBe(CFG_PATH)
    expect(copyFile.mock.calls[0][1]).toMatch(/^C:\\backup\\USER\.cfg\..+\.bak$/)
    expect(copyFile.mock.invocationCallOrder[0]).toBeLessThan(writeTextFile.mock.invocationCallOrder[0])

    const [path, text] = writeTextFile.mock.calls[0]
    expect(path).toBe(CFG_PATH)
    expect(text).toContain('-- mine')
    expect(text).toContain('sys_maxFps = 120')
    expect(text).toContain('r_ssdo = 3')
    expect(text).toContain('r_VSync = 0')
  })

  it('removes a variable whose checkbox was switched off', async () => {
    mockFiles({ cfg: 'sys_maxFps = 144\nr_ssdo = 3\n' })
    const wrapper = await mountComponent()

    wrapper.vm.form['sys_maxFps'].enabled = false
    await wrapper.vm.save()

    const text = writeTextFile.mock.calls[0][1]
    expect(text).not.toContain('sys_maxFps')
    expect(text).toContain('r_ssdo = 3')
  })

  it('creates a new file without a backup when none exists', async () => {
    mockFiles()
    const wrapper = await mountComponent()

    wrapper.vm.form['sys_maxFps'] = { enabled: true, value: '90' }
    await wrapper.vm.save()

    expect(copyFile).not.toHaveBeenCalled()
    expect(writeTextFile.mock.calls[0][1]).toContain('sys_maxFps = 90')
  })

  it('does not save invalid values', async () => {
    mockFiles({ cfg: '' })
    const wrapper = await mountComponent()

    wrapper.vm.form['sys_maxFps'] = { enabled: true, value: 'abc' }
    await wrapper.vm.$nextTick()
    await wrapper.vm.save()

    expect(wrapper.vm.hasErrors).toBe(true)
    expect(writeTextFile).not.toHaveBeenCalled()
  })

  it('builds console commands for the enabled telemetry settings', async () => {
    mockFiles({ cfg: 'server.game.telemetry.enabled = 1\ngrpc.client.server.port = 2950\n' })
    const wrapper = await mountComponent()

    expect(wrapper.vm.telemetryCommands).toBe('server.game.telemetry.enabled 1\ngrpc.client.server.port 2950')
  })
})
