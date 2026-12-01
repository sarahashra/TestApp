export const permissionGroups = [
  ['AI assistant', [['ai.delete','Delete AI chat sessions'],['ai.manage','Manage AI assistant settings'],['ai.view','View AI chat history']]],
  ['Administration', [['departments.manage','Create, edit, and delete departments'],['roles.manage','Create, edit, and delete roles'],['tenants.manage','Create, edit, and delete tenants (stores)'],['departments.view','View departments'],['roles.view','View roles and permissions'],['tenants.view','View tenants (stores)']]],
  ['Categories', [['categories.manage','Create, edit, hide, and delete categories'],['categories.view','View categories']]],
  ['Cities', [['cities.manage','Create, edit, and delete cities'],['cities.view','View shipping cities']]],
  ['Contact', [['contact.view','View contact submissions']]],
  ['Customers', [['customers.manage','Add customers, update passwords, block, and delete customers'],['customers.view','View customers and their orders']]],
  ['Dashboard', [['dashboard.view','View dashboard overview']]],
  ['Feedback', [['feedback.manage','Create, edit, approve, and delete feedback'],['feedback.view','View product feedback']]],
  ['Inventory', [['restock.manage','Cancel and manage restock notification subscriptions'],['inventory.manage','Update product stock levels'],['inventory.view','View inventory (low / out of stock)'],['restock.view','View restock notification subscriptions']]],
  ['Loyalty', [['loyalty.manage','Approve feedback rewards and configure loyalty rules'],['loyalty.view','View feedback rewards, invitations, and loyalty history']]],
  ['Monitoring', [['monitoring.view','View frontend errors and user issue reports']]],
  ['Orders', [['refunds.manage','Approve, reject, and process refunds'],['orders.manage','Update order status, cancel, and confirm payments'],['orders.view','View orders list & details'],['refunds.view','View refund requests and audit trail']]],
  ['Products', [['products.manage','Create, edit, and delete products'],['products.view','View products list & details']]],
  ['Reports & analytics', [['reports.view','View analytics and reports']]],
  ['Settings', [['pages.manage','Edit content pages (privacy, return policy, etc.)'],['home.manage','Edit home page settings (hero, collections, sections)'],['settings.manage','Update general store settings'],['pages.view','View content pages (privacy, about, etc.)'],['home.view','View home page settings (hero, collections, etc.)'],['settings.view','View store settings']]],
  ['Shipping methods', [['shipping.manage','Create, edit, enable/disable, and delete shipping methods'],['shipping.view','View shipping methods']]],
  ['Subscribers', [['subscribers.send','Send announcement emails to all subscribers'],['subscribers.view','View newsletter subscribers']]],
  ['Translations', [['translations.manage','Manage translation keys and texts']]],
  ['Users', [['users.manage','Change user roles'],['users.view','View admin users']]],
];
const permissionIds = new Set(permissionGroups.flatMap(([, entries]) => entries.map(([id]) => id)));
export const initialRoles = [
  { id: '6a1c241440c0d59da6209547', name: 'Administrator', key: 'ADMIN', status: 'Active', permissions: [...permissionIds], protected: true },
  { id: '6a1c241440c0d59da620954a', name: 'Staff', key: 'USER', status: 'Active', permissions: [] },
];

export function validatePermissions(values) {
  return Array.isArray(values) && values.every(id => permissionIds.has(id)) ? [...new Set(values)] : null;
}
