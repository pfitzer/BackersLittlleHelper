import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import i18n from '../../i18n'
import About from '../About.vue'

describe('About', () => {
  const wrapper = () => mount(About, { global: { plugins: [i18n] } })

  it('says that the app is unofficial and not endorsed by RSI or CIG', () => {
    const text = wrapper().find('[data-testid="unofficial"]').text()

    expect(text).toMatch(/unofficial/i)
    expect(text).toMatch(/Roberts Space Industries/)
    expect(text).toMatch(/Cloud Imperium Games/)
  })

  it('ships the SDK licence and notice unmodified', () => {
    const view = wrapper()

    expect(view.find('[data-testid="sdk-licence"]').text()).toContain('Star Citizen')
    expect(view.find('[data-testid="sdk-licence"]').text()).toMatch(/Do not sublicense RSI materials/)
    expect(view.find('[data-testid="sdk-notice"]').text()).toMatch(/Cloud Imperium Games/)
  })

  it('shows a support and privacy contact and the free statement', () => {
    const text = wrapper().text()

    expect(text).toContain('info@mp-development.de')
    expect(text).toMatch(/free/i)
  })
})
