/**
 * Messages Store
 * Handles messages and confirmation dialogs
 */
import {defineStore} from 'pinia';
import { stores } from '@/store/index';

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
      failureFatal: ''                    // failure is fatal (logout instead of message close)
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
     */
    showFailure(message, details = '', fatal = false) {
      this.failureMessage = message;
      this.failureDetails = details
      this.failureFatal = fatal;
      this.failureDialog = true;
    },
  }

});

