<template>
  <div class="card bg-base-300/50 backdrop-blur-md shadow-xl mb-6 border border-primary/20" data-section="about">
    <div class="card-body">
      <h3 class="card-title text-secondary mb-2">{{ $t('about.title') }}</h3>
      <p class="text-sm">{{ $t('about.version', { version }) }}</p>
      <p class="text-sm mt-2" data-testid="unofficial">{{ $t('about.unofficial') }}</p>
      <p class="text-sm opacity-80 mt-2">{{ $t('about.trademarks') }}</p>
      <p class="text-sm opacity-80 mt-2">{{ $t('about.free') }}</p>
      <p class="text-sm opacity-80 mt-2">{{ $t('about.privacy') }}</p>
      <p class="text-sm mt-2">{{ $t('about.contact') }} <span class="font-mono">{{ contact }}</span></p>

      <div class="collapse collapse-arrow bg-base-100/30 mt-4">
        <input type="checkbox" data-control="licences" />
        <div class="collapse-title text-sm font-semibold">{{ $t('about.licences') }}</div>
        <div class="collapse-content text-xs">
          <p class="mb-2">{{ $t('about.licenceSplit') }}</p>
          <h4 class="font-semibold mt-2">Star Citizen SDK: NOTICE</h4>
          <pre class="whitespace-pre-wrap font-mono opacity-80" data-testid="sdk-notice">{{ sdkNotice }}</pre>
          <h4 class="font-semibold mt-2">Star Citizen SDK: LICENSE</h4>
          <pre class="whitespace-pre-wrap font-mono opacity-80" data-testid="sdk-licence">{{ sdkLicence }}</pre>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import sdkLicence from '../../licenses/starcitizen-sdk/LICENSE?raw'
import sdkNotice from '../../licenses/starcitizen-sdk/NOTICE?raw'
import pkg from '../../package.json'

const version = pkg.version
const contact = 'info@mp-development.de'
</script>
