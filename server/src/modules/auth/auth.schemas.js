const { z } = require('zod');

const email = z.email('Enter a valid email address').max(254).transform((value) => value.toLowerCase());
const name = z.string().trim().min(1, 'Enter your name').max(80);
// 72 bytes is the most bcrypt looks at.
const newPassword = z
  .string()
  .min(10, 'Use at least 10 characters')
  .refine((value) => Buffer.byteLength(value) <= 72, 'Use at most 72 characters');
const token = z.string().min(20).max(200);

module.exports = {
  register: z.object({ name, email, password: newPassword }),
  login: z.object({
    identifier: z.string().trim().min(1, 'Enter your email').max(254),
    password: z.string().min(1, 'Enter your password').max(200),
  }),
  emailOnly: z.object({ email }),
  tokenOnly: z.object({ token }),
  resetPassword: z.object({ token, password: newPassword }),
  changePassword: z.object({ currentPassword: z.string().max(200).optional(), password: newPassword }),
  acceptInvite: z.object({ name, password: newPassword }),
  email,
  name,
};
