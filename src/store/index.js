import { useApiStore } from '@/store/api';
import { useChangesStore } from "@/store/changes";
import { useCommentsStore } from "@/store/comments";
import { useConfigStore } from "@/store/config";
import { useCorrectionsStore } from "@/store/corrections";
import { useCriteriaStore } from "@/store/criteria";
import { useEssayStore } from "@/store/essay";
import { useItemsStore } from "@/store/items";
import { useLayoutStore } from "@/store/layout";
import { useLevelsStore } from "@/store/levels";
import { useMessagesStore } from "@/store/messages";
import { usePagesStore } from "@/store/pages";
import { usePointsStore } from "@/store/points";
import { usePreferencesStore } from "@/store/preferences";
import { useResourcesStore } from "@/store/resources";
import { useSettingsStore } from "@/store/settings";
import { useSnippetsStore } from "@/store/snippets";
import { useSummariesStore } from "@/store/summaries";
import { useTasksStore } from "@/store/tasks";
import { useTemplateStore } from "@/store/templates";
import { useUserStore } from "@/store/user";
import { useAssessmentsStore } from '@/store/assessments';

/**
 * Service locator for pinia stores
 */

const configStores = {
    config: () => useConfigStore(),
    layout: () => useLayoutStore(),
    messages: () => useMessagesStore()
}

const startStores = {
    api: () => useApiStore(),
    assessments: () => useAssessmentsStore(),
    user: () => useUserStore()
}

const assessmentStores = {
    changes: () => useChangesStore(),
    comments: () => useCommentsStore(),
    corrections: () => useCorrectionsStore(),
    criteria: () => useCriteriaStore(),
    essay: () => useEssayStore(),
    items: () => useItemsStore(),
    levels: () => useLevelsStore(),
    pages: () => usePagesStore(),
    points: () => usePointsStore(),
    preferences: () => usePreferencesStore(),
    resources: () => useResourcesStore(),
    settings: () => useSettingsStore(),
    snippets: () => useSnippetsStore(),
    summaries: () => useSummariesStore(),
    tasks: () => useTasksStore(),
    templates: () => useTemplateStore(),
}

export const stores = Object.assign({}, configStores, startStores, assessmentStores);

async function clearStores(stores) {
    for (const key of Object.values(stores)) {
        const store = key();
        await store.clearStorage();
    }
}

/**
 * Clear all data of the start related stores
 */
export async function clearStartStores() {
    await clearStores(startStores);
}

/**
 * Clear all data of the assessments related stores
 */
export async function clearAssessmentStores() {
    await clearStores(assessmentStores);
}

/**
 * Clear all data of all stores
 */
export async function clearAllStores() {
    await clearStores(configStores);
    await clearStores(startStores);
    await clearStores(assessmentStores);
}