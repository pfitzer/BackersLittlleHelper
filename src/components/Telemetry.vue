<template>
  <div class="max-w-4xl mx-auto">
    <h2 class="text-4xl font-bold mb-2 bg-gradient-to-r from-primary to-secondary bg-clip-text text-transparent">
      {{ $t('telemetry.title') }}
    </h2>
    <p class="text-sm opacity-70 mb-6">{{ $t('telemetry.intro') }}</p>

    <div v-if="!supported" class="alert alert-warning mb-6">
      <span>{{ $t('telemetry.unsupported') }}</span>
    </div>

    <!-- Privacy notice, shown before the first use -->
    <div v-else-if="!prefs.privacyAccepted" class="card bg-base-300/50 backdrop-blur-md shadow-xl mb-6 border border-primary/20" data-section="privacy">
      <div class="card-body">
        <h3 class="card-title text-secondary mb-2">{{ $t('telemetry.privacy.title') }}</h3>
        <p class="text-sm mb-2">{{ $t('telemetry.privacy.reads') }}</p>
        <p class="text-sm mb-2">{{ $t('telemetry.privacy.stays') }}</p>
        <p class="text-sm mb-2">{{ $t('telemetry.privacy.readOnly') }}</p>
        <p class="text-sm mb-4">
          {{ $t('telemetry.privacy.contact') }}
          <a :href="issuesUrl" target="_blank" class="link link-primary">{{ issuesUrl }}</a>
        </p>
        <div class="card-actions">
          <button class="btn btn-primary" data-action="accept-privacy" @click="acceptPrivacy">
            {{ $t('telemetry.privacy.accept') }}
          </button>
        </div>
      </div>
    </div>

    <template v-else>
      <!-- Onboarding -->
      <div class="card bg-base-300/50 backdrop-blur-md shadow-xl mb-6 border border-primary/20" data-section="onboarding">
        <div class="card-body">
          <h3 class="card-title text-secondary mb-2">{{ $t('telemetry.onboarding.title') }}</h3>
          <ol class="list-decimal ml-5 text-sm space-y-1">
            <li>{{ $t('telemetry.onboarding.stepEnable') }}</li>
            <li>{{ $t('telemetry.onboarding.stepPassphrase') }}</li>
            <li>{{ $t('telemetry.onboarding.stepConnect') }}</li>
          </ol>
          <p class="text-sm opacity-70 mt-2">{{ $t('telemetry.onboarding.userCfgHint') }}</p>
          <div class="card-actions mt-2">
            <button class="btn btn-secondary btn-sm" @click="$emit('navigate-to', 'usercfg')">
              {{ $t('telemetry.onboarding.openUserCfg') }}
            </button>
          </div>
        </div>
      </div>

      <!-- Connection -->
      <div class="card bg-base-300/50 backdrop-blur-md shadow-xl mb-6 border border-primary/20" data-section="connection">
        <div class="card-body">
          <div class="flex items-center justify-between mb-2">
            <h3 class="card-title text-secondary">{{ $t('telemetry.connection.title') }}</h3>
            <span class="badge" :class="statusBadgeClass" data-testid="status">{{ $t(`telemetry.states.${status.state}`) }}</span>
          </div>

          <p v-if="gameConfig.external" class="text-sm text-warning mb-2" data-testid="external-warning">
            {{ $t('telemetry.warnings.external') }}
          </p>
          <p v-if="gameConfig.found && !gameConfig.enabled" class="text-sm opacity-70 mb-2" data-testid="not-enabled">
            {{ $t('telemetry.warnings.notEnabled') }}
          </p>

          <div class="form-control mb-3">
            <label class="label" for="telemetry-address"><span class="label-text">{{ $t('telemetry.connection.address') }}</span></label>
            <input id="telemetry-address" v-model="address" type="text" class="input input-sm font-mono w-full max-w-xs" :disabled="connecting || connected" />
            <span class="text-xs opacity-60 mt-1">{{ $t('telemetry.connection.addressHint') }}</span>
          </div>

          <div class="form-control mb-3">
            <label class="label" for="telemetry-passphrase"><span class="label-text">{{ $t('telemetry.connection.passphrase') }}</span></label>
            <div class="flex gap-2 items-center">
              <input
                id="telemetry-passphrase"
                v-model="passphrase"
                :type="showPassphrase ? 'text' : 'password'"
                autocomplete="off"
                spellcheck="false"
                class="input input-sm font-mono flex-1 max-w-md"
                :disabled="connecting || connected"
              />
              <button type="button" class="btn btn-sm btn-secondary" @click="showPassphrase = !showPassphrase">
                {{ showPassphrase ? $t('telemetry.connection.hide') : $t('telemetry.connection.show') }}
              </button>
            </div>
            <span class="text-xs opacity-60 mt-1" data-testid="passphrase-hint">
              {{ gameConfig.passphrase ? $t('telemetry.connection.passphraseFromCfg') : $t('telemetry.connection.passphraseHint') }}
            </span>
          </div>

          <div class="flex items-center gap-2 mb-4">
            <input id="telemetry-auto" type="checkbox" class="checkbox checkbox-primary checkbox-sm" :checked="prefs.autoConnect" @change="setAutoConnect($event.target.checked)" />
            <label for="telemetry-auto" class="text-sm cursor-pointer">{{ $t('telemetry.connection.autoConnect') }}</label>
          </div>

          <div class="flex gap-2">
            <button v-if="!connected && !connecting" class="btn btn-primary" :disabled="busy" data-action="connect" @click="connectNow">
              {{ $t('telemetry.connection.connect') }}
            </button>
            <button v-else class="btn btn-secondary" data-action="disconnect" @click="disconnect">
              {{ $t('telemetry.connection.disconnect') }}
            </button>
          </div>

          <p v-if="errorText" class="text-sm text-error mt-3" data-testid="error">{{ errorText }}</p>
        </div>
      </div>

      <!-- HUD overlays -->
      <div class="card bg-base-300/50 backdrop-blur-md shadow-xl mb-6 border border-primary/20" data-section="huds">
        <div class="card-body">
          <h3 class="card-title text-secondary mb-1">{{ $t('hud.title') }}</h3>
          <p class="text-sm opacity-70">{{ $t('hud.intro') }}</p>
          <p class="text-xs opacity-60 mb-2">{{ $t('hud.requirement') }}</p>

          <div class="flex flex-wrap items-center gap-2 mb-3">
            <button class="btn btn-sm" :class="huds.editMode.value ? 'btn-primary' : 'btn-secondary'" data-action="edit-mode" @click="huds.setEditMode(!huds.editMode.value)">
              {{ huds.editMode.value ? $t('hud.editModeOff') : $t('hud.editModeOn') }}
            </button>
            <label class="flex items-center gap-2 text-sm">{{ $t('hud.shortcut') }}
              <input readonly class="input input-sm input-bordered w-44 font-mono text-center" :value="huds.editShortcut.value" data-control="shortcut" :placeholder="$t('hud.shortcutPress')" @keydown.prevent="captureShortcut" />
            </label>
            <span class="text-xs opacity-60">{{ $t('hud.shortcutHint') }}</span>
          </div>

          <div v-for="id in availableHuds" :key="id" class="py-3 border-t border-primary/10" :data-hud="id">
            <div class="flex items-center justify-between mb-2">
              <span class="font-semibold">{{ $t(`hud.names.${id}`) }}</span>
              <div class="flex gap-2">
                <button class="btn btn-sm btn-secondary" data-action="reset" @click="huds.resetLayout(id)">{{ $t('hud.reset') }}</button>
                <button v-if="!huds.openState.value[id]" class="btn btn-sm btn-primary" data-action="open" @click="huds.open(id)">{{ $t('hud.open') }}</button>
                <button v-else class="btn btn-sm btn-secondary" data-action="close" @click="huds.close(id)">{{ $t('hud.close') }}</button>
              </div>
            </div>
            <div class="flex flex-wrap items-center gap-4 text-sm">
              <label class="flex items-center gap-2">{{ $t('hud.scale') }}
                <input type="range" min="0.5" max="3" step="0.1" class="range range-xs w-40" :value="huds.styleOf(id).scale" data-control="scale" @input="huds.setStyle(id, { scale: Number($event.target.value) })" />
                <span class="font-mono w-10">{{ huds.styleOf(id).scale.toFixed(1) }}</span>
              </label>
              <label class="flex items-center gap-2">{{ $t('hud.opacity') }}
                <input type="range" min="0.2" max="1" step="0.05" class="range range-xs w-40" :value="huds.styleOf(id).opacity" data-control="opacity" @input="huds.setStyle(id, { opacity: Number($event.target.value) })" />
                <span class="font-mono w-10">{{ Math.round(huds.styleOf(id).opacity * 100) }}%</span>
              </label>
              <label class="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" class="checkbox checkbox-sm" :checked="huds.styleOf(id).frame" data-control="frame" @change="huds.setStyle(id, { frame: $event.target.checked })" />
                {{ $t('hud.frame') }}
              </label>
              <label v-if="!huds.styleOf(id).frame" class="flex items-center gap-2">{{ $t('hud.backdrop') }}
                <input type="range" min="0" max="0.9" step="0.05" class="range range-xs w-32" :value="huds.styleOf(id).backdrop" data-control="backdrop" @input="huds.setStyle(id, { backdrop: Number($event.target.value) })" />
                <span class="font-mono w-10">{{ Math.round(huds.styleOf(id).backdrop * 100) }}%</span>
              </label>
            </div>
          </div>

          <p v-if="huds.error.value" class="text-sm text-error mt-2" data-testid="hud-error">{{ huds.error.value }}</p>
        </div>
      </div>

      <!-- Automatic HUD profiles -->
      <div class="card bg-base-300/50 backdrop-blur-md shadow-xl mb-6 border border-primary/20" data-section="profiles">
        <div class="card-body">
          <h3 class="card-title text-secondary mb-1">{{ $t('hud.auto.title') }}</h3>
          <p class="text-sm opacity-70 mb-2">{{ $t('hud.auto.intro') }}</p>

          <label class="flex items-center gap-2 mb-2">
            <input type="checkbox" class="checkbox checkbox-sm" data-control="auto" :checked="profiles.settings.value.auto" @change="profiles.setAuto($event.target.checked)" />
            {{ $t('hud.auto.enable') }}
          </label>

          <div class="flex flex-wrap items-center gap-4 text-sm mb-3">
            <span>{{ $t('hud.auto.current') }}:
              <span class="badge badge-info" data-testid="profile">{{ $t(`hud.profiles.${profiles.profile.value ?? 'none'}`) }}</span>
            </span>
            <label class="flex items-center gap-2">{{ $t('hud.auto.forced') }}
              <select class="select select-sm select-bordered" data-control="forced" :value="profiles.settings.value.forced ?? ''" @change="profiles.setForced($event.target.value || null)">
                <option value="">{{ $t('hud.auto.automatic') }}</option>
                <option v-for="name in profileNames" :key="name" :value="name">{{ $t(`hud.profiles.${name}`) }}</option>
              </select>
            </label>
            <label class="flex items-center gap-2">{{ $t('hud.auto.dwell') }}
              <input type="range" min="0" max="5000" step="250" class="range range-xs w-32" data-control="dwell" :value="profiles.settings.value.dwellMs" @input="profiles.setDwell(Number($event.target.value))" />
              <span class="font-mono w-14">{{ (profiles.settings.value.dwellMs / 1000).toFixed(2) }} s</span>
            </label>
          </div>

          <table class="table table-sm">
            <thead>
              <tr>
                <th>{{ $t('hud.auto.mapping') }}</th>
                <th v-for="id in availableHuds" :key="id">{{ $t(`hud.names.${id}`) }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="name in profileNames" :key="name">
                <td>{{ $t(`hud.profiles.${name}`) }}</td>
                <td v-for="id in availableHuds" :key="id">
                  <input type="checkbox" class="checkbox checkbox-sm" :data-map="`${name}:${id}`" :checked="(profiles.settings.value.mapping[name] ?? []).includes(id)" @change="profiles.setMapped(name, id, $event.target.checked)" />
                </td>
              </tr>
              <tr>
                <td>{{ $t('hud.auto.pinned') }}</td>
                <td v-for="id in availableHuds" :key="id">
                  <input type="checkbox" class="checkbox checkbox-sm" :data-pin="id" :checked="profiles.settings.value.pinned.includes(id)" @change="profiles.setPinned(id, $event.target.checked)" />
                </td>
              </tr>
            </tbody>
          </table>
          <p class="text-xs opacity-60 mt-2">{{ $t('hud.auto.note') }}</p>
        </div>
      </div>

      <!-- Live data -->
      <div v-if="connected" class="card bg-base-300/50 backdrop-blur-md shadow-xl mb-6 border border-primary/20" data-section="live">
        <div class="card-body">
          <h3 class="card-title text-secondary mb-2">{{ $t('telemetry.live.title') }}</h3>
          <p v-if="!frame" class="text-sm opacity-70">{{ $t('telemetry.live.waiting') }}</p>
          <table v-else class="table table-sm">
            <tbody>
              <tr v-for="id in previewFields" :key="id">
                <td class="opacity-70">{{ $t(`telemetry.live.fields.${id}`) }}</td>
                <td class="font-mono" :data-field="id">{{ formatValue(frame.fields[id]) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTelemetry, isTelemetrySupported, PREVIEW_FIELDS } from '../composables/useTelemetry'
import { useHuds, AVAILABLE_HUDS } from '../composables/useHuds'
import { useHudProfiles } from '../composables/useHudProfiles'
import { PROFILES } from '../utils/hudProfiles'

defineEmits(['navigate-to'])

const { t: $t } = useI18n()
const {
  status, frame, prefs, gameConfig, busy, commandError, connected, defaultAddress,
  init, connect, disconnect, setAutoConnect, acceptPrivacy, readGameConfig
} = useTelemetry()

const huds = useHuds()
const profiles = useHudProfiles()
const profileNames = PROFILES
const availableHuds = AVAILABLE_HUDS

function shortcutFromEvent(event) {
  const code = event.code
  let key = null
  if (/^Key[A-Z]$/.test(code)) key = code.slice(3)
  else if (/^Digit\d$/.test(code)) key = code.slice(5)
  else if (/^F([1-9]|1\d|2[0-4])$/.test(code)) key = code
  if (!key) return null
  const parts = []
  if (event.ctrlKey) parts.push('Ctrl')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')
  if (!parts.length && !/^F/.test(key)) return null // letters and digits need a modifier
  return [...parts, key].join('+')
}

function captureShortcut(event) {
  const shortcut = shortcutFromEvent(event)
  if (shortcut) huds.setEditShortcut(shortcut)
}
const supported = isTelemetrySupported()
const previewFields = PREVIEW_FIELDS
const issuesUrl = 'https://github.com/pfitzer/BackersLittlleHelper/issues'

const address = ref(defaultAddress.value)
const passphrase = ref('')
const showPassphrase = ref(false)

const connecting = computed(() => status.value.state === 'connecting')

const statusBadgeClass = computed(() => ({
  'badge-success': status.value.state === 'connected',
  'badge-warning': status.value.state === 'connecting' || status.value.state === 'stale',
  'badge-error': status.value.state === 'rejected'
}))

const errorText = computed(() => {
  if (commandError.value) return commandError.value
  if (status.value.state === 'rejected') return $t('telemetry.errors.rejected')
  if (status.value.state === 'disconnected' && status.value.lastError) {
    return `${$t('telemetry.errors.unreachable')} (${status.value.lastError})`
  }
  return ''
})

onMounted(async () => {
  if (!supported) return
  await init()
  await huds.init()
  await profiles.init()
  await readGameConfig()
})

// Prefill from the player's USER.cfg (the app does not store the passphrase itself)
watch(gameConfig, config => {
  if (!passphrase.value && config.passphrase) passphrase.value = config.passphrase
  if (address.value === '127.0.0.1:2942' || !address.value) address.value = defaultAddress.value
}, { immediate: true, deep: true })

function connectNow() {
  return connect({ passphrase: passphrase.value, address: address.value })
}

function formatValue(value) {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(1)
  if (typeof value === 'boolean') return value ? $t('userCfg.on') : $t('userCfg.off')
  if (typeof value === 'object') {
    if ('current' in value) return `${formatValue(value.current)} / ${formatValue(value.max)}`
    if ('ordinal' in value) return value.name ?? String(value.ordinal)
    if ('enabled' in value) return value.active ? $t('userCfg.on') : $t('userCfg.off')
  }
  return String(value)
}

defineExpose({ address, passphrase, errorText, formatValue, connectNow })
</script>
