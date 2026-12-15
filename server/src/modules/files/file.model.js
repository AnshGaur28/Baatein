const mongoose = require('mongoose');

const DAY_SECONDS = 24 * 60 * 60;

const fileSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true },
    key: { type: String, required: true },
    name: { type: String, required: true },
    type: { type: String, required: true },
    size: { type: Number, required: true },
    // Removed once the file is sent. Files that were never sent disappear.
    pendingSince: Date,
  },
  { timestamps: true },
);

fileSchema.index({ pendingSince: 1 }, { expireAfterSeconds: DAY_SECONDS });

module.exports = mongoose.model('File', fileSchema);
