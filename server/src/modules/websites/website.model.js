const mongoose = require('mongoose');
const { PLANS } = require('./plan');
const { companyField } = require('../companies/company.model');

// A website that shows the chat bubble.
const websiteSchema = new mongoose.Schema(
  {
    company: companyField,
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
    plan: { type: String, enum: PLANS, default: 'none' },
    // The last day that is paid for. Only with a plan.
    paidUntil: String,
    // Who pays for the plan, and hears when it ends.
    ownerEmail: String,
    // The last email about this plan, so that none is sent twice.
    planNotice: String,
  },
  { timestamps: true },
);

websiteSchema.index({ company: 1, name: 1 });

module.exports = mongoose.model('Website', websiteSchema);
