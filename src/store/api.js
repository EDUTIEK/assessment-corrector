/**
 * API Store
 * Handles the communication with the backend
 */
import { clearAllStores, clearAssessmentStores, clearStartStores, stores } from "@/store";
import {defineStore} from 'pinia';
import axios from 'axios';
import Cookies from 'js-cookie';
import i18n from "@/plugins/i18n";
import md5 from 'md5';
import Change from '@/data/Change';
import Correction from '@/data/Correction';
import Item from '@/data/Item';
import Snippet from '@/data/Snippet';
import ApiResult from '@/data/ApiResult';
import ChangeResponse from '@/data/ChangeReponse';
import { acquireInstanceLock } from '@/lib/InstanceLock';

const { t } = i18n.global;
const sendInterval = 1000;      // time (ms) to wait for sending open savings to the backend

function handleBeforeUnload(event) {
  if (stores.changes().hasStoredChanges) {
    event.preventDefault();
    event.returnValue = '';
  }
}

export const useApiStore = defineStore('api', {

  state: () => {
    return {
      // saved in storage
      userId: '',                         // identifying id of the current user
      assId: '',                          // identifying id of the assessment
      contextId: '',                      // identifying id of the context for permission checks
      asAdmin: '',                        // app is opened for administrator (permission will be checked in the backend)
      itemKey: '',                        // identifying key of the correction item
      userToken: '',                      // authentication token
      timeOffset: 0,                      // difference between server time and client time (ms)

      // not saved
      itemByLink: false,                  // item is selected by link
      intervals: {
        api: {},                          // list of all registered timer intervals for the api
        assessment: {},                   // list of all registered timer intervals for assessment data, indexed by their name
        item: {}                          // list of all registered timer intervals for item data, indexed by their name
      },
      lastSendingTry: 0,                  // timestamp of the last try to send data (milliseconds)
      lastLoadingTry: 0,                  // timestamp of the last try to load data (milliseconds)
    }
  },

  /**
   * Getter functions (with params) start with 'get', simple state queries not
   */
  getters: {

    isLoading: state => state.lastLoadingTry > 0,
    isSending: state => state.lastSendingTry > 0,

    storedItemKey: state => localStorage.getItem('xlasCorrectorItemKey'),

    getRequestConfig(state) {

      /**
       * Get the config object for REST requests
       *
       * @param {string} token
       * @returns {{baseURL: (string|*), responseType: string, responseEncoding: string, params: URLSearchParams, timeout: number}}
       */
      const fn = () => {
        let baseURL = stores.config().backendUrl;
        let params = new URLSearchParams();

        // cut query string and set it as params
        // a REST path is added as url to the baseURL by axios calls
        let position = baseURL.search(/\?+/);
        if (position != -1) {
          params = new URLSearchParams(baseURL.substr(position))
          baseURL = baseURL.substr(0, position);
        }

        // add parameters
        // the userId is not sent directly, but determined from the token
        if (state.assId) {
          params.append('ass_id', state.assId);
        }
        if (state.contextId) {
          params.append('context_id', state.contextId);
        }
        if (state.asAdmin) {
          params.append('as_admin', state.asAdmin);
        }

        return {
          baseURL: baseURL,
          params: params,
          timeout: 30000,             // milliseconds
          responseType: 'json',       // default
          responseEncoding: 'utf8',   // default
          headers: {
            'Authorization': 'Bearer ' + state.userToken
          }
        }
      }
      return fn;
    },

    getEssayUrl(state) {

      /**
       * Get the Url for loading an essay as pdf file
       * @param {int} essay_id
       * @returns {string}
       */
      const fn = function (essay_id) {
        const config = this.getRequestConfig();
        return config.baseURL + '/corrector/file/essaytask/essay/' + essay_id + '/inline?' + config.params.toString();
      }
      return fn;
    },

    getSummaryPdfUrl(state) {

      /**
       * Get the Url for loading a summary pdf
       * @param {Summary} summary
       * @returns {string}
       */
      const fn = function (summary) {
        const config = this.getRequestConfig();
        return config.baseURL + '/corrector/file/task/summary/' + summary.id + '/inline?' + config.params.toString();
      }
      return fn;
    },

    getSnippetsUrl(state) {

      /**
       * Get the Url for loading a snippet Excel file
       * @param {string} summary
       * @returns {string}
       */
      const fn = function (purpose) {
        const config = this.getRequestConfig();
        return config.baseURL + '/corrector/file/task/snippets_' + purpose + '/0/attachment?' + config.params.toString();
      }
      return fn;
    },

    getServerTime(state) {

      /**
       * Get the server unix timestamp (s) corresponding to a client timestamp (ms)
       * @param {number} clientTime
       * @returns {number}
       */
      const fn = function (clientTime) {
        return clientTime == 0 ? 0 : Math.floor((clientTime - state.timeOffset) / 1000);
      }
      return fn;
    },

    getDownloadTitle(state) {

      /**
       * Get a full title for downloading files
       * @param {string} title
       * @param {boolean} with_details
       * @returns {string}
       */
      const fn = function (title, with_details = true) {
        let elements = [];
        elements.push(stores.settings().Assessment.title ?? '');

        if (with_details) {
          if (stores.tasks().countTasks > 1) {
            elements.push(stores.tasks().currentTitle ?? '');
          }
          elements.push(stores.items().currentItem.pseudonym ?? '');
        }

        elements.push(title);

        return elements.filter(el => el !== '').join(' - ');
      }
      return fn;
    },
  },

  actions: {

    /**
     * Send a request to the backend.
     * HTTP errors reject with an error that still carries the Axios response
     * (status, data, headers) when the server sent one.
     * @returns {Promise<axios.AxiosResponse<any>>}
     */
    request(method, url, config = {}) {
      const defaultConf = this.getRequestConfig();
      return axios.request(Object.assign({
        method: method.toUpperCase(),
        url: url,
      }, defaultConf, config, {
        headers: Object.assign({}, defaultConf.headers, config.headers),
      })).then(response => {

        // Refresh the auth token with the value from the REST response
        // Each REST call will generate a new auth token
        // A token has only a certain valid time (e.g. one our)
        // Within this time a new REST call must be made to get a new valid token
        const token = response.headers['x-access-token'];
        if (token) {
          this.userToken = token;
          localStorage.setItem('xlasCorrectorUserToken', token);
        }

        // Set the offset between server time and client time
        // The offset is used to calculate the correct remaining time of the task
        // The offset should be set from the response of a REST call
        // when the response data transfer is short (JSON)
        const time = response.headers['x-server-time'];
        if (time) {
          const serverTimeMs = time * 1000;
          const clientTimeMs = Date.now();
          this.timeOffset = clientTimeMs - serverTimeMs;
          localStorage.setItem('xlasCorrectorTimeOffset', this.timeOffset);
        }
        return response;
      }).catch(error => {
        const response = error.response ?? error.cause?.response;
        if (response) {
          error.response = response;
        }
        throw error;
      });
    },

    /**
     * Load a file as BLOB from the backend
     *  - GET, PUT can be set as 'method' in the config
     *  - for PUT additional data can be set as 'data' in the config
     * @returns {Promise<Blob | null>}
     */
    loadBlob(url, config = {}) {
      return this.request('get', url, Object.assign({
        responseType: 'blob',
        timeout: 60000,
      }, config)).then(r => r.status === 200 ? r.data : null);
    },

    /**
     * Load a file from the backend
     *  - GET, PUT can be set as 'method' in the config
     *  - for PUT additional data can be set as 'data' in the config
     */
    async downloadFile(title, url, config = {})
    {
      const response = await this.loadBlob(url, config);
      const objectUrl = URL.createObjectURL(response);

      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = title
      document.body.appendChild(a); // required in Firefox
      a.click();
      document.body.removeChild(a);

      URL.revokeObjectURL(objectUrl); // free memory
    },

    /**
     * Clear the state and store
     */
    async clearStorage() {
      try {
        this.$reset();
        localStorage.removeItem('xlasCorrectorUserId');
        localStorage.removeItem('xlasCorrectorAssId');
        localStorage.removeItem('xlasCorrectorContextId');
        localStorage.removeItem('xlasCorrectorAsAdmin');
        localStorage.removeItem('xlasCorrectorItemKey');
        localStorage.removeItem('xlasCorrectorUserToken');
        localStorage.removeItem('xlasCorrectorTimeOffset');
      }
      catch (err) {
        console.log(err);
      }
    },

    /**
     * Save the state to the store
     */
    async saveToStorage() {
      try {
        localStorage.setItem('xlasCorrectorUserId', this.userId);
        localStorage.setItem('xlasCorrectorAssId', this.assId);
        localStorage.setItem('xlasCorrectorContextId', this.contextId);
        localStorage.setItem('xlasCorrectorAsAdmin', this.asAdmin);
        localStorage.setItem('xlasCorrectorItemKey', this.itemKey);
        localStorage.setItem('xlasCorrectorUserToken', this.userToken);
        localStorage.setItem('xlasCorrectorTimeOffset', this.timeOffset);
      }
      catch (err) {
        console.log(err);
      }
    },

    /**
     * Init the state
     * Take the state from the cookies or from the local store
     * Trigger a reload of all data if cookie values differ from the local store
     */
    async init() {
      const hasLock = await acquireInstanceLock();
      if (!hasLock) {
        stores.messages().showFailure(t('apiAlreadyRunning'),
          '',
          false
        );
        return;
      }

      window.addEventListener('beforeunload', handleBeforeUnload);

      // get the opening parameters
      let newUserId = this.getParam('userId');
      let newUserToken = this.getParam('userToken');
      let newAsAdmin =  this.getParam('asAdmin');
      let newBackendUrl = this.getParam('backendUrl');
      let newReturnUrl = this.getParam('returnUrl');
      let query = this.getParam('query');

      let newContext = false;
      let newItem = false;

      const configStore = stores.config();
      const layoutStore = stores.layout();

      await configStore.loadFromConfig();
      await configStore.loadFromStorage();
      await layoutStore.loadFromStorage();

      // take values formerly stored
      this.userId = localStorage.getItem('xlasCorrectorUserId') ?? '';
      this.assId = localStorage.getItem('xlasCorrectorAssId') ?? '';
      this.contextId = localStorage.getItem('xlasCorrectorContextId') ?? '';
      this.asAdmin = localStorage.getItem('xlasCorrectorAsAdmin') ?? '';
      this.itemKey = localStorage.getItem('xlasCorrectorItemKey') ?? '';
      this.userToken = localStorage.getItem('xlasCorrectorUserToken') ?? '';
      this.timeOffset = Math.floor(localStorage.getItem('xlasCorrectorTimeOffset') ?? 0);

      // handle a password change request
      if (query == 'password') {
        console.log('show password');
        layoutStore.setShowWelcome();
        layoutStore.showPasswordCodeDialog = true;
        return;
      }

      // handle deep linking
      let newAssId = null, newContextId = null, newTaskId = null, newWriterId = null;
      if (query?.startsWith('open')) {
        let parts = query.split("/");
        newAssId = parts[1] ?? null;
        newContextId = parts[2] ?? null;
        newTaskId = parts[3] ?? null;
        newWriterId = parts[4] ?? null;
      }

      // these values need a reload of the assessment data
      if (newUserId !== null && newUserId != this.userId) {
        this.userId = newUserId;
        this.userToken = '';
        newContext = true;
      }
      if (newAsAdmin !== null && newAsAdmin != this.asAdmin) {
        this.asAdmin = newAsAdmin
        newContext = true;
      }
      if (newAssId !== null && newAssId != this.assId) {
        this.assId = newAssId;
        newContext = true;
      }
      if (newContextId !== null &&  newContextId != this.contextId) {
        this.contextId = newContextId;
        newContext = true;
      }

      // these values need a reload of the item
      if (newTaskId !== null && newWriterId !== null) {
        this.itemKey = Item.buildKey(newTaskId, newWriterId);
        this.itemByLink = true;
        newItem = true;
      }
      if (!this.itemKey) {
        newItem = true;
      }

      // these values can be changed without data or item reload
      if (newBackendUrl!== null && newBackendUrl != configStore.backendUrl) {
        configStore.applyData({ backendUrl: newBackendUrl });
      }
      if (newReturnUrl!== null && newReturnUrl != configStore.returnUrl) {
        configStore.applyData({ returnUrl: newReturnUrl });
      }
      if (newUserToken !== null && newUserToken != this.userToken) {
        this.userToken = newUserToken;
      }

      // save the state
      await this.saveToStorage();
      await configStore.saveToStorage();

      if (!this.userToken || !this.userId) {
        await clearAssessmentStores();
        layoutStore.setShowWelcome();
        return;
      }

      await stores.user().loadFromStorage();
      await stores.assessments().loadFromStorage();

      if (stores.user().hasToAccept) {
        layoutStore.setShowAgreement();
        return;
      }

      if (stores.user().hasToChangePassword) {
        layoutStore.setShowPasswordChange();
        return;
      }

      if (!this.assId || !this.contextId) {
        await clearAssessmentStores();
        layoutStore.setShowAssessmentList();
        return;
      }

      this.initAfterDetermination(newContext, newItem);
    },

    /**
     * @returns {Promise<boolean>}
     */
    async initAfterDetermination(newContext, newItem) {

      const changesStore = stores.changes();
      await changesStore.loadFromStorage();

      if (changesStore.countChanges > 0) {
        if (newContext) {
          console.log('init: open saving, new context');
          await this.loadDataFromStorage();
          stores.layout().initialized = false;
          stores.layout().showDataReplaceConfirmation = true;
          return false;
        } else if (newItem) {
          console.log('init: open saving, same context, new item');
          await this.loadDataFromStorage();
          stores.layout().initialized = false;
          stores.layout().showItemReplaceConfirmation = true;
          return false;
        } else {
          console.log('init: open saving, same context, same item');
          await this.loadDataFromStorage();
          return await this.initAfterKeepDataConfirmed();
        }
      } else {
        console.log('init: no open saving');
        return await this.initAfterReplaceDataConfirmed();
      }
    },


    /**
     * init after the replacement of all data is confirmed
     * @returns {Promise<boolean>}
     */
    async initAfterReplaceDataConfirmed() {
      console.log('initAfterReplaceDataConfirmed');
      await clearAssessmentStores();
      await this.saveToStorage();
      stores.layout().showDataReplaceConfirmation = false;
      stores.layout().showItemReplaceConfirmation = false;

      if (await this.loadDataFromBackend() && this.loadItemFromBackend(this.itemKey)) {
        this.finishInitialisation();
        return true;
      }
      return false;
    },

    /**
     * Init after the keeping the data of the item with open sendings
     * - Load the basic assessment data from the backend to get a current list of items
     * - If the item with open sendings is not in the list, add it afterward
     *
     * @returns {Promise<boolean>}
     */
    async initAfterKeepDataConfirmed() {
      console.log('initAfterKeepDataConfirmed');
      stores.layout().showDataReplaceConfirmation = false;
      stores.layout().showItemReplaceConfirmation = false;

      this.itemKey = localStorage.getItem('xlasCorrectorItemKey');
      await this.loadItemFromStorage(this.itemKey);
      const item = stores.items().getItem(this.itemKey);

      if (await this.loadDataFromBackend()) {
        await stores.items().saveItem(item);
        await this.loadItemFromStorage(this.itemKey);
        this.finishInitialisation();
        return true;
      }
      return false;
    },

    /**
     * Finish the initialization
     * set config-dependent layout states
     */
    finishInitialisation() {

      if (stores.summaries().isOneAuthorized) {
        stores.comments().setShowOtherCorrections(true);
      }
      if (this.itemKey && this.itemByLink) {
        stores.layout().setShowItem();
      } else {
        stores.layout().finishInitialisation();
      }
    },

    /**
     * Get an opening parameter value (null if not set)
     * Delete it to distinct an instant reload from a later manual reload
     */
    getParam(key) {
      const value = sessionStorage.getItem('xlas_corrector_' + key);
      sessionStorage.removeItem('xlas_corrector_' + key);
      return value;
    },

    /**
     * Load all data from the storage
     */
    async loadDataFromStorage() {
      console.log("loadDataFromStorage...");
      this.setLoading(true);
      this.clearAllIntervals(['api', 'assessment']);

      await stores.config().loadFromStorage();
      await stores.user().loadFromStorage();
      await stores.assessments().loadFromStorage();
      await stores.criteria().loadFromStorage();
      await stores.items().loadFromStorage();
      await stores.levels().loadFromStorage();
      await stores.preferences().loadFromStorage();
      await stores.resources().loadFromStorage();
      await stores.settings().loadFromStorage();
      await stores.snippets().loadFromStorage();
      await stores.tasks().loadFromStorage();
      await stores.templates().loadFromStorage();

      this.setLoading(false);
      this.setApiIntervals();
      return true;
    },

    /**
     * Load the data of a new correction item from storage
     * This requires the itemKey to be set
     */
    async loadItemFromStorage(itemKey) {
      console.log("loadItemFromStorage...");
      this.setLoading(true);
      this.clearAllIntervals(['api', 'item']);

      // take first item if none is chosen or if chosen item does not exist
      const itemsStore = stores.items();
      if (itemsStore.hasItems && (itemKey == '' || !stores.items().getItem(itemKey))) {
        itemKey = itemsStore.firstKey
      }

      this.itemKey = itemKey;
      localStorage.setItem('xlasCorrectorItemKey', this.itemKey);

      await stores.changes().loadFromStorage();
      await stores.comments().loadFromStorage();
      await stores.corrections().loadFromStorage();
      await stores.essay().loadFromStorage();
      await stores.pages().loadFromStorage();
      await stores.points().loadFromStorage();
      await stores.summaries().loadFromStorage();

      stores.comments().setMarkerChange();
      stores.items().updateCurrentKeys();
      stores.tasks().updateCurrentKeys();
      stores.layout().initForItem();
      this.setLoading(false);
      this.setApiIntervals();
      return true;
    },

    /**
     * Load assessments from the backend
     * @returns {Promise<boolean>}
     */
    async loadAssessmentsFromBackend() {
      console.log("loadAssessmentsFromBackend...");

      this.setLoading(true);

      let response = {};
      try {
        response = await this.request('get', '/corrector/start/assessments');
      }
      catch (error) {
        this.handleLoadingError(error);
        return false;
      }

      await stores.assessments().loadFromBackend(response.data);

      this.setLoading(false);
      return true;
    },

    /**
     * Load common data from the backend
     * @returns {Promise<boolean>}
     */
    async loadDataFromBackend() {
      console.log("loadDataFromBackend...");

      this.setLoading(true);
      this.clearAllIntervals(['api', 'assessment']);

      let response = {};
      try {
        response = await this.request('get', '/corrector/data');
      }
      catch (error) {
        this.handleLoadingError(error);
        return false;
      }

      await stores.config().loadFromBackend(response.data['Assessment']['Config']);
      await stores.levels().loadFromBackend(response.data['Assessment']['GradeLevels']);
      await stores.settings().loadFromBackend('Assessment', response.data['Assessment']['Settings']);

      await stores.items().loadFromBackend(response.data['Task']['Items']);
      await stores.preferences().loadFromBackend(response.data['Task']['Preferences']);
      await stores.resources().loadFromBackend(response.data['Task']['Resources']);
      await stores.settings().loadFromBackend('Task', response.data['Task']['Settings']);
      await stores.snippets().loadFromBackend(response.data['Task']['Snippets']);
      await stores.tasks().loadFromBackend(response.data['Task']['Tasks']);
      await stores.templates().loadFromBackend(response.data['Task']['Templates']);

      await stores.settings().loadFromBackend('EssayTask', response.data['EssayTask']['Settings']);

      this.setLoading(false);
      this.setApiIntervals();
      return true;
    },


    /**
     * Load the data of a new correction item from the backend
     * @returns {Promise<boolean>}
     */
    async loadItemFromBackend(itemKey) {
      console.log("loadItemFromBackend...");
      this.setLoading(true);
      this.clearAllIntervals(['api', 'item']);

      // take first item if none is chosen or if chosen item does not exist
      const itemsStore = stores.items();
      if (itemsStore.hasItems && (itemKey == '' || !stores.items().getItem(itemKey))) {
        itemKey = itemsStore.firstKey ?? '';
      }

      let response = {};
      const task_id = Item.extractTaskId(itemKey);
      const writer_id = Item.extractWriterId(itemKey);
      try {
        response = await this.request('get', '/corrector/item/' + task_id + '/' + writer_id);
      }
      catch (error) {
        this.handleLoadingError(error);
        return false;
      }

      // set the itemKey here before loading and check it in the loadFromBackend() functions
      // otherwise a fast navigation between writers may cause wrong assignments (race condition)
      this.itemKey = itemKey;
      localStorage.setItem('xlasCorrectorItemKey', this.itemKey);
      await itemsStore.saveItem(new Item(response.data['Task']['Item']));

      // dismiss open changes from other items
      // this avoids a race condition on quick navigation between writers
      await stores.changes().clearStorage();

      await stores.essay().loadFromBackend(response.data['EssayTask']['Essay']);
      await stores.pages().loadFromBackend(response.data['EssayTask']['Pages']);

      await stores.corrections().loadFromBackend(response.data['Task']['Corrections']);
      await stores.criteria().loadFromBackend(response.data['Task']['Criteria']);
      await stores.comments().loadFromBackend(response.data['Task']['Comments']);
      await stores.points().loadFromBackend(response.data['Task']['Points']);
      await stores.summaries().loadFromBackend(response.data['Task']['Summaries']);

      stores.comments().setMarkerChange();
      stores.items().updateCurrentKeys();
      stores.tasks().updateCurrentKeys();
      stores.layout().initForItem();
      this.setLoading(false);
      this.setApiIntervals();
      return true;
    },

    /**
     * Load shared templates from the backend
     * @returns {Promise<boolean>}
     */
    async loadOtherTemplates(task_id) {
      console.log("loadOtherTemplates...");

      try {
        this.setLoading(true);
        const response = await this.request('get', '/corrector/entities/task/templates/' + task_id);
        await stores.templates().loadOtherTemplates(response.data, task_id);
        this.setLoading(false);
        return true;
      }
      catch (error) {
        this.handleLoadingError(error);
        return false;
      }
    },

    /**
     * Handle an error during the loading of data
     */
    handleLoadingError(error) {
      this.setLoading(false);
      if (error.response?.status === 401 && !stores.config().returnUrl) {
        stores.layout().setShowLogin(t('apiMessageUnauthorized'));
      } else {
        console.log(error.response);
        stores.messages().showFailure(t('apiLoadingDataFailed'),
          error?.response.data ?? error?.response.statusText ?? '',
          false // function(){this.closeAndClear(true)}.bind(this)
          );
      }
    },

    /**
     * Handle an error during the sending of data
     */
    handleSendingError(error) {
      this.setSending(false);
      if (error.response?.status === 401 && !stores.config().returnUrl) {
        stores.layout().setShowLogin(t('apiMessageUnauthorized'));
      } else {
        console.log(error.response);
        stores.messages().showFailure(t('apiSendingDataFailed'),
          error?.response.data ?? error?.response.statusText ?? ''
        );
      }
    },


    /**
     * Periodically send changes to the backend
     * Timer is set in initialisation
     *
     * @param {bool} manual invocation
     * @return {bool}
     */
    async sendChangesToBackend(manual) {
      const changesStore = stores.changes();

      if (changesStore.countChanges > 0) {
        // don't interrupt with a running request
        if (!(await this.checkSending(true))) {

          this.setSending(true);
          try {
            const time = Date.now();
            const data = {'Task': {}};
            data['Task'][Change.TYPE_SNIPPETS] = await stores.snippets().getChangedData(time);
            data['Task'][Change.TYPE_TEMPLATE] = await stores.templates().getChangedData(time);
            data['Task'][Change.TYPE_PREFERENCES] = await stores.preferences().getChangedData(time);
            data['Task'][Change.TYPE_COMMENT] = await stores.comments().getChangedData(time);
            data['Task'][Change.TYPE_POINTS] = await stores.points().getChangedData(time);
            data['Task'][Change.TYPE_SUMMARY] = await stores.summaries().getChangedData(time);

            const response = await this.request('put', '/corrector/changes', {data});

            for (const component in response.data ?? []) {
              const changes = response.data[component];
              for (const type in changes ?? []) {
                await changesStore.setChangesSent(type, changes[type],  time)
              }
            }
          }
          catch (error) {
            this.setSending(false);
            if (manual) {
              this.handleSendingError(error);
            }
            return false;
          }
          this.setSending(false);
        }
      }
      return changesStore.countChanges == 0;
    },

    async selectAssessment(assId, contextId) {
      if (assId == this.assId && contextId == this.contextId) {
        stores.layout().setShowItemList();
        return;
      }

      const action = async function() {
        this.assId = assId;
        this.contextId = contextId;
        this.itemKey = '';

        await clearAssessmentStores();
        await this.saveToStorage();
        await this.loadDataFromBackend();
        stores.layout().setShowItemList();
      }.bind(this)

      if (await stores.api().sendChangesToBackend()) {
        action();
      } else {
        stores.messages().showConfirm(
          t('apiChangeAssessment'),
          t('apiConfirmDiscardOpenChanges'),
          stores.items().currentItem?.title,
          action
        );
      }
    },

    async selectItem(newKey) {
      if (newKey == this.itemKey) {
        stores.layout().setShowItem();
        return;
      }

      const action = async function() {
        await this.loadItemFromBackend(newKey); // will clear the changes store
        if (stores.summaries().isOneAuthorized) {
          stores.comments().setShowOtherCorrections(true);
        }
        stores.layout().setShowItem();

      }.bind(this);

      if (await stores.api().sendChangesToBackend()) {
        action();
      } else {
        stores.messages().showConfirm(
          t('apiChangeItem'),
          t('apiConfirmDiscardOpenChanges'),
          stores.items().currentItem?.title,
          action
        );
      }
    },

    /**
     * Close the correction and clear all data
     * @param {bool} forced  don't ask if open changes exist
     */
    async closeAndClear(forced) {

      const action = async function() {
        this.clearAllIntervals(['api', 'assessment', 'item']);

        if (stores.config().returnUrl) {
          await clearAllStores();
          window.removeEventListener('beforeunload', handleBeforeUnload);
          window.location = stores.config().returnUrl;
        } else {
          this.sendLogout(); // don't wait
          await clearAllStores();
          await stores.config().loadFromConfig();
          stores.layout().setShowWelcome();
        }
      }.bind(this);

      if (!forced && stores.changes().hasStoredChanges) {
          stores.messages().showConfirm(
            stores.config().returnUrl ? t('allCloseCorrection') : t('allLogout'),
            t('apiConfirmDiscardOpenChanges'),
        stores.items().currentItem?.title,
            action
          );
      }
      else {
        action();
      }
    },


    /**
     * Post a login request
     * @return {ApiResult}
     */
    async sendLogin(login, password) {
      try {
        const formData = new FormData();
        formData.append('login', login);
        formData.append('password', password);

        this.setSending(true);
        const response = await this.request('post', '/corrector/start/login', {data: formData});
        this.setSending(false);

        this.userId = response.data.user_id;
        localStorage.setItem('xlasCorrectorUserId', this.userId);
        await stores.user().loadFromBackend(response.data);
        return new ApiResult(true);

      } catch (error) {
        this.setSending(false);
        if (error.response?.status === 401 && error.response.data?.failed_message) {
          return new ApiResult(false, 401, error.response.data.failed_message);
        } else {
          console.log(error);
          return new ApiResult(false, error.response?.status, t('apiLoginFailed'));
        }
      }
    },

    /**
     * Send a logout
     */
    async sendLogout() {
      try {
        this.setSending(true);
        const response = await this.request('put', '/corrector/start/logout');
        this.setSending(false);

        await clearStartStores();
        return new ApiResult(true);

      } catch (error) {
        console.log(error);
        this.setSending(false);
        return new ApiResult(false, error.response?.status, error.response?.data);
      }
    },

    /**
     * Send acceptance of the user agreement
     */
    async sendAgreement() {
      try {
        this.setSending(true);
        const response = await this.request('put', '/corrector/start/agreement');
        this.setSending(false);
        await stores.user().setAccepted();
        return new ApiResult(true);

      } catch (error) {
        this.handleSendingError(error);
        return new ApiResult(false, error.response?.status, error.response?.data);
      }
    },

    /**
     * Send a request for a password change code
     * @return ApiResult
     */
    async sendPasswordRequest(email) {
      try {
        const formData = new FormData();
        formData.append('email', email);

        this.setSending(true);
        const response = await this.request('post', '/corrector/start/password/request', {data: formData});
        this.setSending(false);
        return new ApiResult(true);

      } catch (error) {
        this.handleSendingError(error);
        return new ApiResult(false, error.response?.status, error.response?.data);
      }
    },

    /**
     * Send a request to check a password code
     * @return ApiResult
     */
    async sendPasswordCode(login, code) {
      try {
        const formData = new FormData();
        formData.append('login', login);
        formData.append('code', code);

        this.setSending(true);
        const response = await this.request('post', '/corrector/start/password/code', {data: formData});
        this.setSending(false);
        return new ApiResult(true);

      } catch (error) {
        this.handleSendingError(error);
        return new ApiResult(false, error.response?.status, error.response?.data);
      }
    },

    /**
     * Send a request to change to password
     * @return ApiResult
     */
    async sendPasswordChange(login, code, password, new_password) {
      try {
        const formData = new FormData();
        formData.append('login', login);
        formData.append('code', code);
        formData.append('password', password);
        formData.append('new_password', new_password);

        this.setSending(true);
        const response = await this.request('post', '/corrector/start/password/change', {data: formData});
        this.setSending(false);
        return new ApiResult(true);

      } catch (error) {
        this.handleSendingError(error);
        return new ApiResult(false, error.response?.status, error.response?.data);
      }
    },


    /**
     * Send a summary pdf file
     * @return {ApiResult}
     */
    async sendSummaryPdf(summary, file, onProgress) {

      try {
        const formData = new FormData();
        // 'file' is the POST element
        formData.append('file', file);

        this.setSending(true);
        const response = await this.request(
          'post',
          '/corrector/upload/task/summary/' + summary.task_id + '/' + summary.writer_id,
          {
            data: formData,
            headers: {
              'Content-Type': 'multipart/form-data',
            },
            onUploadProgress: onProgress
          });
        this.setSending(false);

        if (response.data.id) {
          summary.pdf = response.data.id;
          summary.text = '';
          return new ApiResult(true, null, response.data.message);
        } else {
          return new ApiResult(false, null, response.data.message);
        }


      } catch (error) {
        this.handleSendingError(error);
        return new ApiResult(false, null, error.message);
      }
    },


    /**
     * Send a marked pdf file
     * @param {Blob} file
     * @param {string} scope 'own' or 'all'
     * @param {int} task_id
     * @param {int} writer_id
     * @return {string|false} id of the saved file
     */
    async sendMarkedPdf(file, scope, task_id, writer_id) {

      let entity;
      switch (scope) {
        case 'own':
          entity = 'ownpdf';
          break;
        case 'all':
          entity = 'sumpdf';
          break;
        default:
          return false;
      }

      try {
        this.setSending(true);
        const formData = new FormData();
        // 'file' is the POST element
        formData.append('file', file);

        const response = await this.request(
          'post',
          '/corrector/upload/essaytask/' + entity + '/' + task_id + '/' + writer_id,
          {
            data: formData,
            headers: {
              'Content-Type': 'multipart/form-data',
            }
          });
        this.setSending(false);
        return response.data.id;
      } catch (error) {
        this.handleSendingError(error);
        return false;
      }
    },

    /**
     * Download the writing PDF file(s) for selected items
     */
    async downloadWritings(itemKeys) {
      const config = { method: 'put', data: [] };
      for (const key of itemKeys) {
        config.data.push({
          task_id: Item.extractTaskId(key),
          writer_id: Item.extractWriterId(key),
        })
      }

      this.setLoading(true);
      try {
        await this.downloadFile(
          this.getDownloadTitle(t(itemKeys.length == 1 ? 'apiWritingFile' : 'apiWritingFiles'), true),
          '/corrector/file/assessment/writings/0/attachment',
          config
        );
      } catch(error) {
        console.log(error);
      }
      this.setLoading(false);
    },


    /**
     * Download the correction PDF file(s) for selected items
     */
    async downloadCorrections(itemKeys) {
      const config = { method: 'put', data: [] };
      for (const key of itemKeys) {
        config.data.push({
          task_id: Item.extractTaskId(key),
          writer_id: Item.extractWriterId(key),
        })
      }

      this.setLoading(true);
      try {
        await this.downloadFile(
          this.getDownloadTitle(t(itemKeys.length == 1 ? 'apiCorrectionFile' : 'apiCorrectionFiles'), true),
          '/corrector/file/assessment/corrections/0/attachment',
          config
        );
      } catch(error) {
        console.log(error);
      }
      this.setLoading(false);
    },

    /**
     * Send a request to change the authorization of items
     * @return {ApiResult}
     */
    async sendChangeAuthorization(items, change_type) {

      const changes = [];
      for (const item of items) {
        changes.push(new Change({
          type: change_type,
          action: Change.ACTION_SAVE,
          key: item.key,
          item_key: item.key,
          payload: {
            task_id: item.task_id,
            writer_id: item.writer_id,
            corrector_id: Correction.extractCorrectorId(stores.corrections().ownKey)
          }
        }));
      }

      const data = {'Task': {}};
      data['Task'][change_type] = changes;

      if (!(await this.checkSending(true))) {
        try {
          this.setSending(true);
          const response = await this.request('put', '/corrector/changes', {data});
          this.setSending(false);

          let failures = [];
          for (const data of response['data']['Task'][change_type]) {
            const change_response = new ChangeResponse(data);
            if (!change_response.done) {
              const item = items.find(item => item.key == change_response.key);
              failures.push(item.pseudonym + ': ' + change_response.result);
            }
          }
          if (failures.length) {
            return new ApiResult(false, null, failures.join("\n"));
          }
          return new ApiResult(true);

        } catch (error) {
          this.handleSendingError(error);
          return new ApiResult(false, error.response?.status, error.response?.data);
        }
      }
    },

    /**
     * Send a snippes excel file to the backend
     * @param {Blob} file
     * @param {string} purpose
     * @return {bool} import is successful
     */
    async sendSnippets(file, purpose, onProgress) {

      let entity;
      switch (purpose) {
        case Snippet.FOR_COMMENT:
          entity = 'snippets_for_comment';
          break;
        case Snippet.FOR_SUMMARY:
          entity = 'snippets_for_summary';
          break;
        default:
          return false;
      }

      try {
        const formData = new FormData();
        // 'file' is the POST element
        formData.append('file', file);

        this.setSending(true);
        const response = await this.request(
          'post',
          '/corrector/upload/task/' + entity,
          {
            data: formData,
            headers: {
              'Content-Type': 'multipart/form-data',
            },
            onUploadProgress: onProgress
          });
        this.setSending(false);
        return response.data;

      } catch (error) {
        this.handleSendingError(error);
        return false;
      }
    },


    /**
     * Check if a sending of changes is still running
     * Wait up to 5 seconds for a sending to complete
     *
     * @return boolean sending is still going on
     */
    async checkSending() {
      let tries = 0;
      while (tries < 5 && this.lastSendingTry > 0) {
        tries++;
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      return this.lastSendingTry > 0;
    },

    /**
     * Set the sending status
     * @param {boolean} sending status
     */
    setSending(sending) {
      if (sending) {
        this.lastSendingTry = Date.now();
      } else {
        this.lastSendingTry = 0;
      }
    },


    /**
     * Set the sending status
     * @param {boolean} sending status
     */
    setLoading(loading) {
      if (loading) {
        this.lastLoadingTry = Date.now();
      } else {
        this.lastLoadingTry = 0;
      }
    },


    setApiIntervals() {
      this.setInterval('api', 'apiStore.sendChangesToBackend', this.sendChangesToBackend, sendInterval);
    },

    /**
     * Set an timer interval
     * @param {string} scope 'assessment' or 'item'
     * @param {string} name unique name of the interval to set
     * @param {function} handler function that is called
     * @param {integer} interval milliseconds between each call
     */
    setInterval(scope, name, handler, interval) {
      if (name in this.intervals[scope]) {
        clearInterval(this.intervals[scope][name]);
      }
      this.intervals[scope][name] = setInterval(handler, interval);
    },

    /**
     * Clear an timer interval
     * @param {string} scope 'assessment' or 'item'
     * @param {string} name unique name of the interval to set
     */
    clearInterval(scope, name) {
      clearInterval(this.intervals[scope][name]);
    },

    /**
     * Clear all timer intervals in a scope
     * @param {string[]} scopes 'api', 'assessment' or 'item'
     */
    clearAllIntervals(scopes) {
      for(const scope of scopes) {
        for (const name in this.intervals[scope]) {
          clearInterval(this.intervals[scope][name]);
          delete this.intervals[scope][name];
        }
      }
    }
  }
})
