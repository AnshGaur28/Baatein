const { EventEmitter } = require('node:events');
const logger = require('../config/logger');

// Lets services announce what happened without knowing who reacts to it
// (sockets, notifications). Listeners run after the caller's work is saved.
class AppEvents extends EventEmitter {
  on(name, listener) {
    return super.on(name, async (payload) => {
      try {
        await listener(payload);
      } catch (error) {
        logger.error({ err: error, event: name }, 'event listener failed');
      }
    });
  }
}

module.exports = new AppEvents();
