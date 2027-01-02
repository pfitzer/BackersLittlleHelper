import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import HudValue from '../HudValue.vue'
import HudBar from '../HudBar.vue'
import HudWarning from '../HudWarning.vue'
import HudCompass from '../HudCompass.vue'
import HudChips from '../HudChips.vue'
import HudLog from '../HudLog.vue'
import HudRenderer from '../HudRenderer.vue'

const info = { label: 'SPEED', longLabel: 'Speed', unit: 'm/s' }

describe('HudValue', () => {
  it('shows label and the catalog text', () => {
    const wrapper = mount(HudValue, { props: { field: 'speed', info, display: { text: '120.0 m/s', level: null, ratio: null } } })

    expect(wrapper.text()).toContain('SPEED')
    expect(wrapper.find('[data-part="text"]').text()).toBe('120.0 m/s')
  })

  it('shows a dash without data and falls back to the field id without catalog', () => {
    const wrapper = mount(HudValue, { props: { field: 'speed' } })

    expect(wrapper.find('[data-part="text"]').text()).toBe('—')
    expect(wrapper.text()).toContain('speed')
  })

  it('marks the warning level', () => {
    const wrapper = mount(HudValue, { props: { field: 'body_temp', display: { text: '40 °C', level: 'critical', ratio: null } } })

    expect(wrapper.classes()).toContain('hud-level-critical')
  })
})

describe('HudBar', () => {
  it('fills the bar by the ratio and shows the level', () => {
    const wrapper = mount(HudBar, { props: { field: 'health', info, display: { text: '18 %', level: 'danger', ratio: 0.18 } } })

    expect(wrapper.find('[data-part="fill"]').attributes('style')).toContain('width: 18%')
    expect(wrapper.classes()).toContain('hud-level-danger')
  })

  it('shows an empty bar for missing data, never a full one', () => {
    const wrapper = mount(HudBar, { props: { field: 'health', display: { text: '—', level: null, ratio: null } } })

    expect(wrapper.find('[data-part="fill"]').attributes('style')).toContain('width: 0%')
  })
})

describe('HudWarning', () => {
  const active = raw => mount(HudWarning, { props: { field: 'ann_misl', raw, text: 'MISSILE' } }).attributes('data-active')

  it('warns for an annunciator with a major issue, not for a minor one', () => {
    expect(active({ name: 'MAJOR_FLASHING' })).toBe('true')
    expect(active({ name: 'MINOR_ON' })).toBe('false')
    expect(active({ name: 'NOMINAL' })).toBe('false')
  })

  it('is active for true and for an enabled, active availability', () => {
    expect(active(true)).toBe('true')
    expect(active({ enabled: true, active: true })).toBe('true')
  })

  it('is quiet for false, not installed, off and missing data', () => {
    expect(active(false)).toBe('false')
    expect(active({ enabled: false, active: true })).toBe('false')
    expect(active({ enabled: true, active: false })).toBe('false')
    expect(active(null)).toBe('false')
  })

  it('shows the given text, else the label', () => {
    expect(mount(HudWarning, { props: { field: 'x', info: { label: 'LBL' } } }).text()).toBe('LBL')
    expect(mount(HudWarning, { props: { field: 'x', text: 'MISSILE' } }).text()).toBe('MISSILE')
  })
})

describe('HudCompass', () => {
  const needle = raw => mount(HudCompass, { props: { field: 'heading', raw } }).find('[data-part="needle"]').attributes('transform')

  it('rotates the needle by the heading', () => {
    expect(needle(90)).toBe('rotate(90)')
    expect(needle(450)).toBe('rotate(90)')
    expect(needle(-90)).toBe('rotate(270)')
  })

  it('points north without usable data', () => {
    expect(needle(null)).toBe('rotate(0)')
    expect(needle(NaN)).toBe('rotate(0)')
  })
})

describe('HudChips', () => {
  it('shows one chip per field with its text', () => {
    const wrapper = mount(HudChips, {
      props: { fields: ['locomotion', 'operator_mode'], displays: { locomotion: { text: 'ON_FOOT' } } }
    })

    expect(wrapper.findAll('.hud-chip').map(chip => chip.text())).toEqual(['ON_FOOT', '—'])
  })
})

describe('HudLog', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('lists changes newest first, ignores repeats and missing data, and keeps at most max', async () => {
    const wrapper = mount(HudLog, { props: { field: 'qt_state', max: 2, display: { text: 'IDLE' } } })
    const set = async text => { await wrapper.setProps({ display: { text } }); await nextTick() }

    await set('IDLE')
    await set('—')
    await set('SPOOLING')
    await set('JUMPING')

    const texts = wrapper.findAll('[data-part="entry"]').map(entry => entry.text())
    expect(texts).toHaveLength(2)
    expect(texts[0]).toContain('JUMPING')
    expect(texts[1]).toContain('SPOOLING')
  })
})

describe('HudRenderer', () => {
  it('renders each widget type of a layout from the data', () => {
    const layout = {
      widgets: [
        { type: 'chips', fields: ['locomotion'] },
        { type: 'value', field: 'speed' },
        { type: 'bar', field: 'health' },
        { type: 'warning', field: 'ann_misl', text: 'MISSILE' },
        { type: 'compass', field: 'heading' },
        { type: 'log', field: 'qt_state' }
      ]
    }
    const wrapper = mount(HudRenderer, {
      props: {
        layout,
        catalog: { speed: info },
        fields: { ann_misl: true, heading: 180 },
        display: { speed: { text: '5 m/s' }, health: { text: '50 %', ratio: 0.5 }, locomotion: { text: 'ON_FOOT' }, qt_state: { text: 'IDLE' } }
      }
    })

    for (const type of ['chips', 'value', 'bar', 'warning', 'compass', 'log']) {
      expect(wrapper.find(`[data-widget="${type}"]`).exists(), type).toBe(true)
    }
    expect(wrapper.find('[data-widget="warning"]').attributes('data-active')).toBe('true')
    expect(wrapper.find('[data-widget="compass"] [data-part="needle"]').attributes('transform')).toBe('rotate(180)')
  })
})
