const mongoose = require('mongoose');

// The company that runs this installation. Its admins look after the other
// companies, and people who sign up in the app itself write to its team.
const HOME = new mongoose.Types.ObjectId('000000000000000000000001');

// People, conversations and websites belong to one company, and its team never
// sees those of another one.
const companySchema = new mongoose.Schema(
  {
    name: { type: String, default: 'Baatein' },
    welcomeMessage: {
      type: String,
      default: 'Tell us what is going on and someone from the team will pick it up.',
    },
    savedReplies: [{ _id: false, title: { type: String, required: true }, body: { type: String, required: true } }],
  },
  { timestamps: true },
);

// For the other models.
const companyField = { type: mongoose.Schema.Types.ObjectId, ref: 'Company', required: true };
const isHome = (companyId) => HOME.equals(companyId);

module.exports = { Company: mongoose.model('Company', companySchema), HOME, companyField, isHome };
