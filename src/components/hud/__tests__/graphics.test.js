import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '../../../i18n'
import HudRing from '../HudRing.vue'
import HudBody from '../HudBody.vue'
import HudPulse from '../HudPulse.vue'
import HudThermo from '../HudThermo.vue'
import HudWarning from '../HudWarning.vue'
import HudContract from '../HudContract.vue'
import HudLamps from '../HudLamps.vue'
import HudShield from '../HudShield.vue'
import HudSilhouette from '../HudSilhouette.vue'
import HudRenderer from '../HudRenderer.vue'

const plugins = { global: { plugins: [i18n] } }

describe('HudRing', () => {
  const arc = wrapper => wrapper.find('[data-part="arc"]').attributes('stroke-dasharray')
  const filled = wrapper => Number(arc(wrapper).split(' ')[0])
  const full = 2 * Math.PI * 40

  it('draws the ratio as an arc with the text in the middle', () => {
    const wrapper = mount(HudRing, { props: { field: 'oxygen', info: { label: 'OXYGEN' }, display: { text: '50 %', level: null, ratio: 0.5 } } })

    expect(filled(wrapper)).toBeCloseTo(full / 2, 1)
    expect(wrapper.find('[data-part="text"]').text()).toBe('50 %')
    expect(wrapper.text()).toContain('OXYGEN')
  })

  it('is empty without data and takes the warning level', () => {
    expect(filled(mount(HudRing, { props: { field: 'oxygen' } }))).toBe(0)
    expect(mount(HudRing, { props: { field: 'oxygen', display: { text: '9 %', level: 'critical', ratio: 0.09 } } }).classes()).toContain('hud-level-critical')
  })
})

describe('HudBody', () => {
  const fillHeight = wrapper => Number(wrapper.find('[data-part="clip"]').attributes('height'))

  it('fills the figure by the ratio', () => {
    expect(fillHeight(mount(HudBody, { props: { field: 'health', display: { text: '50', ratio: 0.5 } } }))).toBe(60)
    expect(fillHeight(mount(HudBody, { props: { field: 'health', display: { text: '100', ratio: 1 } } }))).toBe(120)
  })

  it('shows only the outline without data and marks the level', () => {
    expect(fillHeight(mount(HudBody, { props: { field: 'health' } }))).toBe(0)
    expect(mount(HudBody, { props: { field: 'health', display: { text: '8', level: 'critical', ratio: 0.08 } } }).classes()).toContain('hud-level-critical')
  })

  it('gives each figure its own clip path so several can be shown', () => {
    const a = mount(HudBody, { props: { field: 'health' } }).find('clipPath').attributes('id')
    const b = mount(HudBody, { props: { field: 'health' } }).find('clipPath').attributes('id')

    expect(a).not.toBe(b)
  })
})

describe('HudPulse', () => {
  it('beats once per heartbeat within limits', () => {
    const period = bpm => mount(HudPulse, { props: { field: 'heart_rate', raw: bpm } }).find('[data-part="line"]').attributes('style')

    expect(period(60)).toContain('animation-duration: 1s')
    expect(period(120)).toContain('animation-duration: 0.5s')
    expect(period(1000)).toContain('animation-duration: 0.3s')
    expect(period(10)).toContain('animation-duration: 2s')
  })

  it('stands still without a usable heart rate', () => {
    for (const raw of [null, 0, NaN, 'x']) {
      expect(mount(HudPulse, { props: { field: 'heart_rate', raw } }).attributes('data-active'), String(raw)).toBe('false')
    }
    expect(mount(HudPulse, { props: { field: 'heart_rate', raw: 70 } }).attributes('data-active')).toBe('true')
  })
})

describe('HudThermo', () => {
  const info = { label: 'BODY T', low: [35.5, 35, 34], high: [38, 39, 40] }

  it('puts the marker higher for a higher reading, for a number and for a gauge', () => {
    const y = raw => Number(mount(HudThermo, { props: { field: 'body_temp', info, raw } }).find('[data-part="marker"]').attributes('y1'))

    expect(y(39)).toBeLessThan(y(36.5))
    expect(y({ current: 39, max: 42 })).toBe(y(39))
  })

  it('keeps the marker inside the tube for readings beyond the scale', () => {
    const y = raw => Number(mount(HudThermo, { props: { field: 'body_temp', info, raw } }).find('[data-part="marker"]').attributes('y1'))

    expect(y(1000)).toBeGreaterThanOrEqual(4)
    expect(y(-1000)).toBeLessThanOrEqual(82)
  })

  it('draws the limit bands from the catalog and has no marker without data', () => {
    const wrapper = mount(HudThermo, { props: { field: 'body_temp', info, raw: null } })

    expect(wrapper.findAll('.hud-thermo-zone').length).toBe(6)
    expect(wrapper.find('[data-part="marker"]').exists()).toBe(false)
  })

  it('uses the given scale when the limits are unknown', () => {
    const wrapper = mount(HudThermo, { props: { field: 'x', info: { label: 'X' }, raw: 5, min: 0, max: 10 } })

    expect(wrapper.find('[data-part="marker"]').exists()).toBe(true)
    expect(mount(HudThermo, { props: { field: 'x', info: { label: 'X' }, raw: 5 } }).find('[data-part="marker"]').exists()).toBe(false)
  })
})

describe('HudWarning invert', () => {
  const active = (raw, invert) => mount(HudWarning, { props: { field: 'breathable', raw, invert, text: 'NO AIR' } }).attributes('data-active')

  it('warns when the value is false, and never for missing data', () => {
    expect(active(false, true)).toBe('true')
    expect(active(true, true)).toBe('false')
    expect(active(null, true)).toBe('false')
  })

  it('keeps the normal behaviour without invert', () => {
    expect(active(true, false)).toBe('true')
    expect(active(false, false)).toBe('false')
  })
})

describe('HudContract', () => {
  const contract = { revision: 2, pending: false, title: 'Courier Run', giver: 'Covalex', objective: 'Collect 3 packages', completed: 1, total: 3, endsAtMs: 1_000_000 + 125_000 }

  it('shows title, giver, objective and progress', () => {
    const wrapper = mount(HudContract, { props: { contract, now: () => 1_000_000 }, ...plugins })

    expect(wrapper.find('[data-part="title"]').text()).toBe('Courier Run')
    expect(wrapper.text()).toContain('Covalex')
    expect(wrapper.find('[data-part="objective"]').text()).toBe('Collect 3 packages')
    expect(wrapper.find('[data-part="progress"]').attributes('style')).toContain('width: 33%')
    expect(wrapper.text()).toContain('1/3')
  })

  it('counts the time down as m:ss and h:mm:ss, and stops at zero', () => {
    const time = (ends, now = 0) => mount(HudContract, { props: { contract: { ...contract, endsAtMs: ends }, now: () => now }, ...plugins }).find('[data-part="time"]').text()

    expect(time(125_000)).toBe('2:05')
    expect(time(3_725_000)).toBe('1:02:05')
    expect(time(1_000, 5_000)).toBe('0:00')
  })

  it('shows no time without a limit, and no progress without objectives', () => {
    const wrapper = mount(HudContract, { props: { contract: { ...contract, endsAtMs: null, total: 0 } }, ...plugins })

    expect(wrapper.find('[data-part="time"]').exists()).toBe(false)
    expect(wrapper.find('[data-part="progress"]').exists()).toBe(false)
  })

  it('says so when no contract is tracked, and dims a pending one', () => {
    expect(mount(HudContract, { props: { contract: null }, ...plugins }).find('[data-part="none"]').exists()).toBe(true)
    expect(mount(HudContract, { props: { contract: { ...contract, pending: true } }, ...plugins }).classes()).toContain('pending')
  })
})

describe('HudLamps', () => {
  const infos = { ann_hit: { label: 'HIT', longLabel: 'Hit Annunciator' }, ifcs_esp: { label: 'ESP' } }

  it('shows one lamp per field with the state of its value', () => {
    const wrapper = mount(HudLamps, {
      props: { fields: ['ann_hit', 'ifcs_esp', 'missing'], infos, raws: { ann_hit: { name: 'MAJOR_FLASHING' }, ifcs_esp: { enabled: true, active: false } } }
    })

    const lamp = id => wrapper.find(`[data-field="${id}"]`)
    expect(lamp('ann_hit').attributes('data-state')).toBe('major')
    expect(lamp('ann_hit').attributes('data-flash')).toBe('true')
    expect(lamp('ann_hit').text()).toBe('HIT')
    expect(lamp('ifcs_esp').attributes('data-state')).toBe('idle')
    expect(lamp('missing').attributes('data-state')).toBe('unknown')
    expect(lamp('missing').text()).toBe('missing')
  })
})

describe('HudShield', () => {
  const fields = ['f', 'b', 'l', 'r']
  const filled = (wrapper, face) => wrapper.find(`[data-face="${face}"] [data-part="arc"]`).attributes('stroke-dasharray')

  it('draws each face with its own ratio, in the order front, back, left, right', () => {
    const displays = { f: { ratio: 1 }, b: { ratio: 0.5 }, l: { ratio: 0.25 }, r: { ratio: 0 } }
    const wrapper = mount(HudShield, { props: { fields, displays }, ...plugins })

    expect(filled(wrapper, 'front')).toBe('100 100')
    expect(filled(wrapper, 'back')).toBe('50 100')
    expect(filled(wrapper, 'left')).toBe('25 100')
    expect(filled(wrapper, 'right')).toBe('0 100')
    expect(wrapper.text()).toContain('Shields')
  })

  it('is empty without data and takes the level of a face', () => {
    const wrapper = mount(HudShield, { props: { fields, displays: { f: { ratio: 0.1, level: 'critical' } } }, ...plugins })

    expect(filled(wrapper, 'back')).toBe('0 100')
    expect(wrapper.find('[data-face="front"]').classes()).toContain('hud-level-critical')
    expect(wrapper.find('[data-face="back"]').classes()).not.toContain('hud-level-critical')
  })
})

describe('HudSilhouette', () => {
  const fields = ['hull', 'f', 'b', 'l', 'r', 'name', 'type']
  const base = { fields, infos: { hull: { label: 'HULL' } } }

  it('fills the ship by the hull ratio and draws the shield faces around it', () => {
    const wrapper = mount(HudSilhouette, {
      props: { ...base, displays: { hull: { text: '60 %', ratio: 0.6, level: null }, f: { ratio: 1 }, b: { ratio: 0.5 }, l: { ratio: 0 }, r: { ratio: 0.25 } }, raws: { name: 'Gladius', type: { name: 'SPACESHIP' } } }
    })

    expect(wrapper.find('[data-part="clip"]').attributes('height')).toBe('60')
    expect(wrapper.find('[data-part="text"]').text()).toBe('60 %')
    expect(wrapper.attributes('data-category')).toBe('fighter')
    expect(wrapper.find('[data-face="front"] [data-part="arc"]').attributes('stroke-dasharray')).toBe('100 100')
    expect(wrapper.find('[data-face="right"] [data-part="arc"]').attributes('stroke-dasharray')).toBe('25 100')
  })

  it('draws the class of the vehicle type and the neutral shape for an unknown ship, empty without data', () => {
    const ground = mount(HudSilhouette, { props: { ...base, raws: { name: 'Anything', type: { name: 'GROUND' } } } })
    const unknown = mount(HudSilhouette, { props: { ...base, raws: { name: 'Unknown ship', type: { name: 'SPACESHIP' } } } })

    expect(ground.attributes('data-category')).toBe('ground')
    expect(unknown.attributes('data-category')).toBe('neutral')
    expect(unknown.find('[data-part="clip"]').attributes('height')).toBe('0')
    expect(unknown.find('[data-part="text"]').text()).toBe('—')
  })

  it('takes the warning level of the hull', () => {
    const wrapper = mount(HudSilhouette, { props: { ...base, displays: { hull: { text: '9 %', ratio: 0.09, level: 'critical' } } } })

    expect(wrapper.classes()).toContain('hud-level-critical')
  })
})

describe('HudRenderer direction and columns', () => {
  const layout = direction => ({ direction, widgets: [{ type: 'column', widgets: [{ type: 'value', field: 'a' }, { type: 'row', widgets: [{ type: 'ring', field: 'b' }] }] }, { type: 'column', widgets: [{ type: 'value', field: 'c' }] }] })

  it('lays the widgets out left to right for a horizontal layout and stacks them otherwise', () => {
    expect(mount(HudRenderer, { props: { layout: layout('horizontal') }, ...plugins }).find('[data-testid="hud-widgets"]').classes()).toContain('horizontal')
    expect(mount(HudRenderer, { props: { layout: layout('vertical') }, ...plugins }).find('[data-testid="hud-widgets"]').classes()).toContain('vertical')
  })

  it('renders columns with their widgets, also rows inside', () => {
    const wrapper = mount(HudRenderer, { props: { layout: layout('horizontal') }, ...plugins })

    const columns = wrapper.findAll('[data-widget="column"]')
    expect(columns).toHaveLength(2)
    expect(columns[0].find('[data-widget="row"] [data-widget="ring"]').exists()).toBe(true)
  })
})

describe('HudRenderer with rows and contract', () => {
  it('renders widgets inside a row next to each other', () => {
    const layout = { widgets: [{ type: 'row', widgets: [{ type: 'ring', field: 'oxygen' }, { type: 'body', field: 'health' }, { type: 'pulse', field: 'heart_rate' }] }, { type: 'contract' }] }
    const wrapper = mount(HudRenderer, { props: { layout, contract: null }, ...plugins })

    const row = wrapper.find('[data-widget="row"]')
    expect(['ring', 'body', 'pulse'].every(type => row.find(`[data-widget="${type}"]`).exists())).toBe(true)
    expect(wrapper.find('[data-widget="contract"]').exists()).toBe(true)
  })
})
