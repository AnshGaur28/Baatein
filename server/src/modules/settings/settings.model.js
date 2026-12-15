const mongoose = require('mongoose');

// A single document that admins edit in the app.
const settingsSchema = new mongoose.Schema({
  _id: { type: String, default: 'workspace' },
  companyName: { type: String, default: 'Baatein' },
  welcomeMessage: {
    type: String,
    default: 'Tell us what is going on and someone from the team will pick it up.',
  },
  savedReplies: [{ _id: false, title: { type: String, required: true }, body: { type: String, required: true } }],
});

module.exports = mongoose.model('Settings', settingsSchema);
