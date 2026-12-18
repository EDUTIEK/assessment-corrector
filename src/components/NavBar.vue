<script setup>
import {stores} from "@/store";
import { nextTick, watch } from 'vue';
import SendingStatus from "@/components/SendingStatus.vue";
import Item from "@/data/Item";

const apiStore = stores.api();
const layoutStore = stores.layout();
const itemsStore = stores.items();
const configStore = stores.config();
const resourcesStore = stores.resources();
const correctionsStore = stores.corrections();
const taskStore = stores.tasks();

async function handleFocusChange() {
  if (layoutStore.focusTarget == 'navigation') {
    await nextTick();
    for (const element of document.getElementsByClassName('app-navigation-item')) {
      element.focus();
      break;
    }
  }
}
watch(() => layoutStore.focusChange, handleFocusChange);

function selectResource(resource) {
  if (resource.type == 'url' && !resource.embedded) {
    window.open(resource.source, 'xlas-corrector-resource-' + resource.key)
  } else {
    resourcesStore.selectResource(resource);
    layoutStore.showResources();
  }
}

function getResourceIcon(resource) {
  switch (resource.type) {
    case "url":
      return (resourcesStore.getResourceIsActive(resource) && layoutStore.isResourcesVisible) ? "mdi-file-link" : "mdi-file-link-outline"
    default:
      return (resourcesStore.getResourceIsActive(resource) && layoutStore.isResourcesVisible) ? "mdi-file" : "mdi-file-outline"
  }
}

function getCorrectionTitle(correction) {
  return (correction.title + ' - ' + correction.initials + ' ' + Item.buildPositionText(correction.position));
}

</script>

<template>
  <v-navigation-drawer id="app-navigation-drawer" elevation="2" width="500" permanent rail
                       @keydown="layoutStore.handleKeyDown"
  >
    <!--
      Put list items instead of the whole list in the tab sequence
      https://developer.mozilla.org/en-US/docs/Web/HTML/Global_attributes/tabindex
    -->
    <v-list tabindex="-1">
      <v-tooltip location="end" open-on-focus
                 :text="$t('allEssayAndCorrection') + (layoutStore.isEssayVisible ? $t('navBarSelected') : '')">
        <template v-slot:activator="{ props }">
          <v-list-item v-bind="props" aria-role="button" class="app-navigation-item" tabindex="0"
                       @click="layoutStore.showEssay();"
                       :aria-label="$t('allEssayAndCorrection') + (layoutStore.isEssayVisible ? $t('navBarSelectedAria') : '')"
          >
            <template v-slot:prepend>
              <v-icon aria-role="hidden"
                      :icon="layoutStore.isEssayVisible && layoutStore.isMarkingVisible ? 'mdi-comment-edit': 'mdi-comment-edit-outline'"></v-icon>
            </template>
          </v-list-item>
        </template>
      </v-tooltip>

      <v-tooltip v-if="correctionsStore.ownCorrection !== null" location="end" open-on-focus
                 :text="$t('allOwnSummaryAndRating') + (layoutStore.isSummaryVisible ? $t('navBarSelected') : '')">
        <template v-slot:activator="{ props }">
          <v-list-item v-bind="props" aria-role="button" class="app-navigation-item" tabindex="0"
                       @click="layoutStore.showSummary();"
                       :aria-label="$t('allOwnSummaryAndRating') + (layoutStore.isSummaryVisible ? $t('navBarSelectedAria') : '')"
          >
            <template v-slot:prepend>
              <v-icon aria-role="hidden"
                      :icon="layoutStore.isSummaryVisible ? 'mdi-file-edit': 'mdi-file-edit-outline'"></v-icon>
            </template>
          </v-list-item>
        </template>
      </v-tooltip>

      <v-divider class="border-opacity-75" v-if="correctionsStore.countCorrections > 1"></v-divider>

      <v-tooltip v-for="correction in correctionsStore.otherCorrections"
                 :key="correction.correction_key"
                 location="end" open-on-focus
                 :text="getCorrectionTitle(correction) + (layoutStore.getCorrectionIsVisible(correction.key) ? $t('navBarSelected') : '')">
        <template v-slot:activator="{ props }">
          <v-list-item v-bind="props" aria-role="button" class="app-navigation-item" tabindex="0"
                       @click="layoutStore.selectCorrection(correction.key);"
                       :aria-label="getCorrectionTitle(correction) + (layoutStore.getCorrectionIsVisible(correction.key) ? $t('navBarSelectedAria') : '')"
          >
            <template v-slot:prepend>
              <v-icon aria-role="hidden"
                      :icon="layoutStore.getCorrectionIsVisible(correction.key) ? 'mdi-account-school' : 'mdi-account-school-outline'"
                      :style="configStore.getCorrectionIconStyle(correction.position)"
              ></v-icon>
            </template>
          </v-list-item>
        </template>
      </v-tooltip>

      <v-divider v-show="taskStore.hasTexts || resourcesStore.hasResources" class="border-opacity-75"></v-divider>

      <v-tooltip location="end" open-on-focus
                 :text="$t('allInstructions') + (layoutStore.isInstructionsVisible ? $t('navBarSelected') : '')">
        <template v-slot:activator="{ props }">
          <v-list-item v-bind="props" aria-role="button" class="app-navigation-item" tabindex="0"
                       v-show="taskStore.hasInstructions"
                       @click="layoutStore.showInstructions();"
                       :aria-label="$t('allInstructions') + layoutStore.isInstructionsVisible ? $t('navBarSelectedAria') : ''"
          >
            <template v-slot:prepend>
              <v-icon aria-role="hidden"
                      :icon="layoutStore.isInstructionsVisible ? 'mdi-text-box': 'mdi-text-box-outline'"></v-icon>
            </template>
          </v-list-item>
        </template>
      </v-tooltip>

      <v-tooltip location="end" open-on-focus
                 :text="$t('allInstructionsPdf') + (layoutStore.isInstructionsPdfVisible ? $t('navBarSelected') : '')">
        <template v-slot:activator="{ props }">
          <v-list-item v-bind="props" aria-role="button" class="app-navigation-item" tabindex="0"
                       v-show="resourcesStore.hasInstruction"
                       @click="layoutStore.showInstructionsPdf();"
                       :aria-label="$t('allInstructionsPdf') + (layoutStore.isInstructionsPdfVisible ? $t('navBarSelectedAria') : '')"
          >
            <template v-slot:prepend>
              <v-icon aria-role="hidden"
                      :icon="layoutStore.isInstructionsPdfVisible ? 'mdi-text-box': 'mdi-text-box-outline'"></v-icon>
            </template>
          </v-list-item>
        </template>
      </v-tooltip>


      <v-tooltip location="end" open-on-focus
                 :text="$t('allSolution') + (layoutStore.isSolutionVisible ? $t('navBarSelected') : '')">
        <template v-slot:activator="{ props }">
          <v-list-item v-bind="props" aria-role="button" class="app-navigation-item" tabindex="0"
                       v-show="taskStore.hasSolution"
                       @click="layoutStore.showSolution();"
                       :aria-label="$t('allSolution') + (layoutStore.isSolutionVisible ? $t('navBarSelectedAria') : '')"
          >
            <template v-slot:prepend>
              <v-icon aria-role="hidden"
                      :icon="layoutStore.isSolutionVisible ? 'mdi-text-box-check': 'mdi-text-box-check-outline'"></v-icon>
            </template>
          </v-list-item>
        </template>
      </v-tooltip>

      <v-tooltip location="end" open-on-focus
                 :text="$t('allSolutionPdf') + (layoutStore.isSolutionPdfVisible ? $t('navBarSelected') : '')">
        <template v-slot:activator="{ props }">
          <v-list-item v-bind="props" aria-role="button" class="app-navigation-item" tabindex="0"
                       v-show="resourcesStore.hasSolution"
                       @click="layoutStore.showSolutionPdf();"
                       :aria-label="$t('allSolutionPdf') + (layoutStore.isSolutionPdfVisible ? $t('navBarSelectedAria') : '')"
          >
            <template v-slot:prepend>
              <v-icon aria-role="hidden"
                      :icon="layoutStore.isSolutionPdfVisible ? 'mdi-text-box-check': 'mdi-text-box-check-outline'"></v-icon>
            </template>
          </v-list-item>
        </template>
      </v-tooltip>


      <v-tooltip v-for="resource in resourcesStore.fileOrUrlResources"
                 :key="resource.key"
                 location="end" open-on-focus
                 :text="resource.title + (resourcesStore.getResourceIsActive(resource) && layoutStore.isResourcesVisible ? $t('navBarSelected') : '')">
        <template v-slot:activator="{ props }">
          <v-list-item v-bind="props" aria-role="button" class="app-navigation-item" tabindex="0"
                       @click="selectResource(resource);"
                       :aria-label="resource.title + (resourcesStore.getResourceIsActive(resource) && layoutStore.isResourcesVisible ? ', ist ausgewählt' : '')"
          >
            <template v-slot:prepend>
              <v-icon aria-role="hidden"
                      :icon="getResourceIcon(resource)"></v-icon>
            </template>
          </v-list-item>
        </template>
      </v-tooltip>

      <v-divider class="border-opacity-75"></v-divider>

      <v-tooltip v-if="correctionsStore.hasCorrection" location="end" open-on-focus
                 :text="$t('snippetsSnippets') + (layoutStore.showSnippetList ? $t('navBarSelected') : '')">
        <template v-slot:activator="{ props }">
          <v-list-item v-bind="props" aria-role="button" class="app-navigation-item" tabindex="0"
                       @click="layoutStore.toggleSnippetList();"
                       :aria-label="$t('snippetsSnippets') + (layoutStore.showSnippetList ? $t('navBarSelectedAria') : '')"
          >
            <template v-slot:prepend>
              <v-icon aria-role="hidden"
                      :icon="layoutStore.isLeftVisible && layoutStore.showSnippetList ? 'mdi-card-text': 'mdi-card-text-outline'"></v-icon>
            </template>
          </v-list-item>
        </template>
      </v-tooltip>

      <v-divider class="border-opacity-75"></v-divider>
    </v-list>

    <template v-slot:append>
      <SendingStatus></SendingStatus>
    </template>


  </v-navigation-drawer>
</template>

<style scoped>

.v-list {
  overflow-x: hidden;
  background-color: #fafafa;
}

.v-list-item {
  background-color: #fafafa !important;
}
</style>
