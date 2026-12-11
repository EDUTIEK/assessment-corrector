<script setup>
import {stores} from "@/store";

const apiStore = stores.api();
const changesStore = stores.changes();

function isSent() {
  return changesStore.countChanges == 0;
}

function isSending() {
  return apiStore.lastSendingTry > 0;
}
</script>

<template>
  <v-list tabindex="-1">
    <v-list-item aria-role="button" class="app-navigation-item" tabindex="0"
                 @click="apiStore.sendChangesToBackend(true)"
                 :disabled="isSent()"
                 :aria-label="isSending() ? $t('SendingStatusSending') : (isSent() ? $t('SendingStatusSent') : $t('SendingStatusSend'))"
                 :title="isSending() ? $t('SendingStatusSending') : (isSent() ? $t('SendingStatusSent') : $t('SendingStatusSend'))"
                 :ripple="false"
    >
      <template v-slot:prepend>
        <v-icon aria-role="hidden"
                :icon="isSending() ? 'mdi-cloud-upload' : (isSent() ? 'mdi-cloud-check-outline' : 'mdi-cloud-outline')"></v-icon>
      </template>
    </v-list-item>
  </v-list>
</template>

<style scoped>

</style>