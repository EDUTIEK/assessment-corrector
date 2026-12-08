<script setup>
import { computed, ref, watch } from "vue";
import {stores} from "@/store";

const configStore = stores.config();
const messagesStore = stores.messages();

const snackbar = ref(false);

watch(() => messagesStore.feedbackDialog, (open) => {
  snackbar.value = open;
});

function onSnackbar(open) {
  if (snackbar.value === open) {
    return;
  }
  messagesStore.feedbackDialog = open;
  snackbar.value = open;
}

/**
 * Feedback text: all HTML is quoted, only newlines become line breaks
 */
const escapeHtml = (text) => text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const feedbackHtml = computed(() => escapeHtml(messagesStore.feedbackText ?? '')
    .replace(/\r?\n/g, '<br />'));

const timeout = computed(() => messagesStore.feedbackAutoClose ? 5000 : -1);

</script>

<template>
  <v-snackbar
      :model-value="snackbar"
      :timeout="timeout"
      location="top"
      variant="text"
      content-class="feedback-snackbar"
      @update:model-value="onSnackbar"
  >
    <v-alert
        v-if="snackbar"
        class="ma-0"
        closable
        :type="messagesStore.feedbackType"
        @click:close="onSnackbar(false)"
    >
      <span v-html="feedbackHtml"></span>
    </v-alert>
  </v-snackbar>

  <v-dialog v-model="messagesStore.failureDialog" persistent  max-width="60em">
    <v-card>
      <v-card-title>
        {{ $t('appMessagesFailureTitle') }}
      </v-card-title>
      <v-card-text>
        <v-alert type="warning" variant="text" color="#0000A0" >
          {{ messagesStore.failureMessage }}
        </v-alert>
        <v-expansion-panels flat v-if="messagesStore.failureDetails">
          <v-expansion-panel
              :title="$t('appMessagesDetails')"
              :text="messagesStore.failureDetails"
          >
          </v-expansion-panel>
        </v-expansion-panels>
      </v-card-text>
      <v-card-actions>
        <v-btn v-if ="messagesStore.failureFatal" @click="stores.api().closeAndClear()">
          <v-icon left icon="mdi-logout-variant"></v-icon>
          <span>{{ configStore.returnUrl ? $t('allEnd') : $t('allLogout') }}</span>
        </v-btn>
        <v-btn v-if ="!messagesStore.failureFatal" @click="messagesStore.failureDialog = false">
          <v-icon left icon="mdi-close"></v-icon>
          <span>{{ $t('allClose') }}</span>
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

  <v-dialog v-model="messagesStore.confirmDialog" persistent  max-width="60em">
    <v-card>
      <v-card-title>
        {{ messagesStore.confirmTitle }}
      </v-card-title>
      <v-card-text>
        <v-alert icon="mdi-help-circle" type="warning" variant="text" color="#0000A0" >
          {{ messagesStore.confirmMessage }}
        </v-alert>
        <v-expansion-panels flat bg-color="blue-grey-lighten-5" v-if="messagesStore.confirmDetails">
          <v-expansion-panel
              :title="$t('appMessagesDetails')"
              :text="messagesStore.confirmDetails"
          >
          </v-expansion-panel>
        </v-expansion-panels>
      </v-card-text>
      <v-card-actions>
        <v-btn v-if ="messagesStore.confirmAction" @click="messagesStore.confirmDialog = false; messagesStore.confirmAction()">
          <span>{{ $t('allContinue') }}</span>
        </v-btn>
        <v-btn @click="messagesStore.confirmDialog = false">
          <span>{{ $t('allCancel') }}</span>
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>

</template>

<style scoped>

/* content-class sits on .v-snackbar__wrapper; drop its frame so only the alert shows */
.v-snackbar__wrapper.feedback-snackbar {
  background: transparent;
  border-radius: 0;
  box-shadow: none;
  min-width: 0;
  min-height: 0;
  overflow: visible;
  padding: 0;
}

.feedback-snackbar .v-snackbar__content {
  padding: 0;
}

</style>