/**
 * Messages Store
 * Handles messages and confirmation dialogs
 */
import {defineStore} from 'pinia';
import { stores } from '@/store/index';
import i18n from '@/plugins/i18n';

const { t } = i18n.global;

export const useMessagesStore = defineStore('messages', {
  state: () => {
    return {
      feedbackDialog: false,              // short feedback dialog
      feedbackType: 'info',               // type of the short feedback
      feedbackText: '',                   // text of the short feedback
      feedbackAutoClose: false,           // auto close the feedback after some seconds

      failureDialog: false,               // show a failure dialog
      failureMessage: '',                 // failure message
      failureDetails: '',                 // details of the failure
      failureAction: '',                  // function to be executed when closed
      failureActionLabel: '',             // label for the action button

      confirmDialog: false,               // show a confirmation dialog
      confirmTitle: '',                   // confirmation message
      confirmMessage: '',                 // confirmation message
      confirmDetails: '',                 // confirmation details
      confirmAction: null                 // function to be executed when confirmed
    }
  },

  /**
   * Getter functions (with params) start with 'get', simple state queries not
   */
  getters: {
  },

  actions: {

    async clearStorage() {
      try {
        this.$reset();
      }
      catch (err) {
        console.log(err);
      }
    },


    /**
     * Show a small feedback message as overly
     * @param {string} type success|info|warning|error
     */
    showFeedback(type, text, auto_close = true) {
      this.feedbackType = type;
      this.feedbackText = text;
      this.feedbackAutoClose = auto_close;
      this.feedbackDialog = true;
    },

    /**
     * Show a dialog with a failure message
     * @param {closure|bool|null} action for the close button (false to hide)
     */
    showFailure(message, details = '', action= null, label = null) {
      this.failureMessage = message;
      this.failureDetails = details
      this.failureAction = action ?? function() {};
      this.failureActionLabel = label ?? t('allClose');
      this.failureDialog = true;
    },

    /**
     * Show a dialog to confirm an action
     */
    showConfirm(title, message, details = '', action = null) {
      this.confirmTitle = title;
      this.confirmMessage = message;
      this.confirmDetails = details
      this.confirmAction = action;
      this.confirmDialog = true;
    },
  }

});

