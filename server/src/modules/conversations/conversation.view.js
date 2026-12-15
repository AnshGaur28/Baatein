const { publicUser, staffUser } = require('../users/user.view');

const shared = (conversation) => ({
  id: conversation.id,
  status: conversation.status,
  subject: conversation.subject,
  assignee: publicUser(conversation.assignee) ?? null,
  lastMessage: conversation.lastMessage ?? null,
  lastMessageAt: conversation.lastMessageAt,
  customerReadAt: conversation.customerReadAt ?? null,
  staffReadAt: conversation.staffReadAt ?? null,
  createdAt: conversation.createdAt,
  resolvedAt: conversation.resolvedAt ?? null,
  rating: conversation.rating
    ? { score: conversation.rating.score, comment: conversation.rating.comment ?? null }
    : null,
});

const forCustomer = (conversation) => ({ ...shared(conversation), unread: conversation.unreadByCustomer });

const forStaff = (conversation) => ({
  ...shared(conversation),
  unread: conversation.unreadByStaff,
  customer: staffUser(conversation.customer),
  website: conversation.website ? { id: conversation.website.id, name: conversation.website.name } : null,
  page: conversation.page ? { url: conversation.page.url, title: conversation.page.title } : null,
  device: conversation.device ?? null,
});

const forUser = (user, conversation) => (user.isStaff ? forStaff(conversation) : forCustomer(conversation));

module.exports = { forCustomer, forStaff, forUser };
