const mongoose = require('mongoose');

// A website that shows the chat bubble.
const websiteSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    // Public: it is part of the snippet on the website.
    key: { type: String, required: true, unique: true },
    // The server of the website signs with it who is signed in there.
    secret: { type: String, required: true, select: false },
    // Addresses like https://shop.example that may show the bubble.
    origins: { type: [String], required: true },
    colour: { type: String, required: true },
    greeting: { type: String, required: true },
    position: { type: String, enum: ['left', 'right'], required: true },
    enabled: { type: Boolean, default: true },
  },
  { timestamps: true },
);

module.exports = mongoose.model('Website', websiteSchema);
