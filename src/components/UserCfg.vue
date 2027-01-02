<template>
  <div class="max-w-4xl mx-auto">
    <h2 class="text-4xl font-bold mb-2 bg-gradient-to-r from-primary to-secondary bg-clip-text text-transparent">
      {{ $t('userCfg.title') }}
    </h2>
    <p class="text-sm opacity-70 mb-2">{{ $t('userCfg.intro') }}</p>
    <p class="text-xs opacity-60 mb-6 font-mono break-all">
      {{ filePath || $t('userCfg.noInstallDir') }}
    </p>

    <div v-if="!filePath" class="alert alert-warning mb-6">
      <span>{{ $t('userCfg.noInstallDir') }}</span>
    </div>

    <template v-else>
      <div class="alert alert-info mb-6">
        <span>{{ $t('userCfg.caveat') }}</span>
      </div>

      <div
        v-for="group in groups"
        :key="group"
        class="card bg-base-300/50 backdrop-blur-md shadow-xl mb-6 border border-primary/20"
      >
        <div class="card-body">
          <h3 class="card-title text-secondary mb-1">{{ $t(`userCfg.groups.${group}`) }}</h3>
          <p v-if="group === 'telemetry'" class="text-sm opacity-70 mb-2">{{ $t('userCfg.telemetryIntro') }}</p>

          <div
            v-for="setting in settingsOf(group)"
            :key="setting.key"
            class="py-3 border-t border-primary/10"
            :data-setting="setting.key"
          >
            <div class="flex items-start gap-3">
              <input
                type="checkbox"
                class="checkbox checkbox-primary checkbox-sm mt-1"
                :id="`use-${setting.key}`"
                v-model="form[setting.key].enabled"
              />
              <div class="flex-1">
                <label :for="`use-${setting.key}`" class="font-semibold cursor-pointer">
                  {{ $t(`userCfg.settings.${setting.i18n}.label`) }}
                </label>
                <code class="ml-2 text-xs opacity-60">{{ setting.key }}</code>
                <p class="text-sm opacity-70">{{ $t(`userCfg.settings.${setting.i18n}.description`) }}</p>
                <p class="text-xs opacity-50">{{ $t('userCfg.gameDefault') }}: {{ displayDefault(setting) }}</p>

                <div v-if="form[setting.key].enabled" class="mt-2 flex flex-wrap items-center gap-2">
                  <select
                    v-if="setting.type === 'toggle'"
                    class="select select-sm"
                    v-model="form[setting.key].value"
                  >
                    <option value="1">{{ $t('userCfg.on') }}</option>
                    <option value="0">{{ $t('userCfg.off') }}</option>
                  </select>
                  <select
                    v-else-if="setting.type === 'select'"
                    class="select select-sm"
                    v-model="form[setting.key].value"
                  >
                    <option v-for="option in setting.options" :key="option" :value="option">
                      {{ $t(`userCfg.settings.${setting.i18n}.options.${option}`) }}
                    </option>
                  </select>
                  <template v-else-if="setting.type === 'passphrase'">
                    <input
                      type="text"
                      class="input input-sm flex-1 min-w-[16rem] font-mono"
                      autocomplete="off"
                      spellcheck="false"
                      v-model="form[setting.key].value"
                    />
                    <button type="button" class="btn btn-sm btn-secondary" @click="newPassphrase(setting)">
                      {{ $t('userCfg.generate') }}
                    </button>
                  </template>
                  <input
                    v-else
                    type="number"
                    class="input input-sm w-40"
                    :min="setting.min"
                    :max="setting.max"
                    v-model="form[setting.key].value"
                  />
                </div>

                <p v-if="setting.risky && form[setting.key].enabled && form[setting.key].value === '1'" class="text-sm text-warning mt-2">
                  {{ $t('userCfg.externalWarning') }}
                </p>
                <p v-if="errorFor(setting)" class="text-sm text-error mt-2">
                  {{ $t(`userCfg.errors.${errorFor(setting)}`) }}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <p class="text-sm opacity-70 mb-4">
        {{ $t('userCfg.keptLines', { count: otherVariableCount }) }}
      </p>

      <div class="flex flex-wrap gap-2 mb-6">
        <button class="btn btn-primary" :disabled="saving || hasErrors" @click="save">
          {{ $t('userCfg.save') }}
        </button>
        <button class="btn btn-secondary" :disabled="saving" @click="loadFile">
          {{ $t('userCfg.reload') }}
        </button>
        <button class="btn btn-secondary" :disabled="!telemetryCommands" @click="copyCommands">
          {{ $t('userCfg.copyCommands') }}
        </button>
      </div>

      <div
        v-if="statusMessage"
        :class="['alert shadow-lg mb-6', statusType === 'success' ? 'alert-success' : statusType === 'error' ? 'alert-error' : 'alert-info']"
      >
        <span>{{ statusMessage }}</span>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { BaseDirectory, readTextFile, writeTextFile, exists, copyFile } from '@tauri-apps/plugin-fs'
import { resolveLiveDirectory } from '../utils/gamePath'
import { parseUserCfg, updateUserCfg } from '../utils/userCfg'
import {
  USER_CFG_SETTINGS,
  USER_CFG_GROUPS,
  generatePassphrase,
  initialValue,
  validateSetting,
  toConsoleCommands
} from '../utils/userCfgSettings'

const { t: $t } = useI18n()

const SETTINGS_FILE = 'settings.json'
const groups = USER_CFG_GROUPS

const filePath = ref('')
const backupDirectory = ref('')
const fileText = ref('')
const statusMessage = ref('')
const statusType = ref('info')
const saving = ref(false)

const form = ref(
  Object.fromEntries(USER_CFG_SETTINGS.map(s => [s.key, { enabled: false, value: initialValue(s) }]))
)

const knownKeys = new Set(USER_CFG_SETTINGS.map(s => s.key.toLowerCase()))

const otherVariableCount = computed(() =>
  [...parseUserCfg(fileText.value).keys()].filter(key => !knownKeys.has(key)).length
)

const hasErrors = computed(() => USER_CFG_SETTINGS.some(s => errorFor(s)))

const telemetryCommands = computed(() =>
  toConsoleCommands(
    USER_CFG_SETTINGS
      .filter(s => s.group === 'telemetry' && form.value[s.key].enabled && !errorFor(s))
      .map(s => ({ key: s.key, value: form.value[s.key].value }))
  )
)

onMounted(async () => {
  await loadSettings()
  if (filePath.value) await loadFile()
})

function settingsOf(group) {
  return USER_CFG_SETTINGS.filter(s => s.group === group)
}

function displayDefault(setting) {
  if (setting.type === 'passphrase') return $t('userCfg.generatedByGame')
  if (setting.type === 'toggle') return setting.default === '1' ? $t('userCfg.on') : $t('userCfg.off')
  if (setting.type === 'select') return $t(`userCfg.settings.${setting.i18n}.options.${setting.default}`)
  return setting.default
}

function errorFor(setting) {
  const entry = form.value[setting.key]
  if (!entry.enabled) return null
  return validateSetting(setting, entry.value)
}

function newPassphrase(setting) {
  form.value[setting.key].value = generatePassphrase()
}

function setStatus(message, type) {
  statusMessage.value = message
  statusType.value = type
}

async function loadSettings() {
  try {
    if (!(await exists(SETTINGS_FILE, { baseDir: BaseDirectory.AppData }))) return
    const loaded = JSON.parse(await readTextFile(SETTINGS_FILE, { baseDir: BaseDirectory.AppData }))
    if (loaded.installationDirectory) {
      filePath.value = `${resolveLiveDirectory(loaded.installationDirectory)}\\USER.cfg`
    }
    backupDirectory.value = loaded.backupDirectory || ''
  } catch (error) {
    console.error('Error loading settings:', error)
  }
}

async function loadFile() {
  try {
    fileText.value = (await exists(filePath.value)) ? await readTextFile(filePath.value) : ''
  } catch (error) {
    console.error('Error reading USER.cfg:', error)
    setStatus($t('userCfg.readError') + ': ' + (error?.message || error), 'error')
    return
  }

  const values = parseUserCfg(fileText.value)
  for (const setting of USER_CFG_SETTINGS) {
    const existing = values.get(setting.key.toLowerCase())
    form.value[setting.key] = existing
      ? { enabled: true, value: existing.value }
      : { enabled: false, value: initialValue(setting) }
  }
  setStatus('', 'info')
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

async function backupExistingFile() {
  if (!(await exists(filePath.value))) return
  const target = backupDirectory.value
    ? `${backupDirectory.value}\\USER.cfg.${timestamp()}.bak`
    : `${filePath.value}.${timestamp()}.bak`
  await copyFile(filePath.value, target)
}

async function save() {
  if (hasErrors.value || !filePath.value) return
  saving.value = true
  try {
    const changes = {}
    for (const setting of USER_CFG_SETTINGS) {
      const entry = form.value[setting.key]
      changes[setting.key] = entry.enabled ? String(entry.value).trim() : null
    }

    await backupExistingFile()
    const updated = updateUserCfg(fileText.value, changes)
    await writeTextFile(filePath.value, updated)
    fileText.value = updated
    setStatus($t('userCfg.saved'), 'success')
    setTimeout(() => { if (statusType.value === 'success') statusMessage.value = '' }, 4000)
  } catch (error) {
    console.error('Error writing USER.cfg:', error)
    setStatus($t('userCfg.writeError') + ': ' + (error?.message || error), 'error')
  } finally {
    saving.value = false
  }
}

async function copyCommands() {
  try {
    await navigator.clipboard.writeText(telemetryCommands.value)
    setStatus($t('userCfg.copied'), 'success')
    setTimeout(() => { if (statusType.value === 'success') statusMessage.value = '' }, 3000)
  } catch (error) {
    setStatus($t('userCfg.copyError') + ': ' + (error?.message || error), 'error')
  }
}

defineExpose({ form, filePath, save, loadFile, telemetryCommands, hasErrors })
</script>
