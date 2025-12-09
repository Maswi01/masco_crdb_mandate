export const mockCustomers = [
  { id: 1, firstName: 'John', middleName: 'Michael', surname: 'Doe', checkNumber: 'CHK-123456', accountNumber: '0150123456789', branch: 'Dar es Salaam Main', phone: '+255 712 345 678' },
  { id: 2, firstName: 'Jane', middleName: 'Rose', surname: 'Smith', checkNumber: 'CHK-789012', accountNumber: '0150987654321', branch: 'Arusha Branch', phone: '+255 713 987 654' },
  { id: 3, firstName: 'Peter', middleName: '', surname: 'Johnson', checkNumber: 'CHK-456789', accountNumber: '0150456789012', branch: 'Mwanza Branch', phone: '+255 714 567 890' },
];

export const mockMandates = [
  { id: 1, customer: mockCustomers[0], totalAmount: '1000000', installmentAmount: '50000', startDate: '2024-01-15', endDate: '2024-12-15', frequency: '1', frequencyType: 'monthly', status: 'Active', createdBy: 'Admin User', createdAt: '2024-01-10' },
  { id: 2, customer: mockCustomers[1], totalAmount: '500000', installmentAmount: '25000', startDate: '2024-02-01', endDate: '2024-11-01', frequency: '1', frequencyType: 'monthly', status: 'Waiting Approval', createdBy: 'John Agent', createdAt: '2024-02-01' },
  { id: 3, customer: mockCustomers[2], totalAmount: '750000', installmentAmount: '37500', startDate: '2024-03-10', endDate: '2025-01-10', frequency: '2', frequencyType: 'weekly', status: 'Active', createdBy: 'Admin User', createdAt: '2024-03-08' },
  { id: 4, customer: mockCustomers[0], totalAmount: '200000', installmentAmount: '20000', startDate: '2024-01-20', endDate: '2024-10-20', frequency: '1', frequencyType: 'monthly', status: 'Rejected', createdBy: 'Jane Manager', createdAt: '2024-01-18' },
  { id: 5, customer: mockCustomers[1], totalAmount: '300000', installmentAmount: '30000', startDate: '2024-02-15', endDate: '2024-12-15', frequency: '1', frequencyType: 'monthly', status: 'Cancelled', createdBy: 'Admin User', createdAt: '2024-02-10' },
];

export const mockPayments = [
  { id: 1, mandate: mockMandates[0], amount: '50000', date: '2024-11-01', status: 'Successful', processedBy: 'System Auto' },
  { id: 2, mandate: mockMandates[0], amount: '50000', date: '2024-10-01', status: 'Successful', processedBy: 'System Auto' },
  { id: 3, mandate: mockMandates[1], amount: '25000', date: '2024-11-01', status: 'Insufficient Amount', processedBy: 'System Auto' },
  { id: 4, mandate: mockMandates[2], amount: '37500', date: '2024-11-15', status: 'Failed', processedBy: 'System Auto' },
  { id: 5, mandate: mockMandates[0], amount: '50000', date: '2024-09-01', status: 'Successful', processedBy: 'System Auto' },
  { id: 6, mandate: mockMandates[2], amount: '37500', date: '2024-11-08', status: 'Defaulter', processedBy: 'System Auto' },
];

// Derive a convenience map of mandateId -> total successful payments, useful for status like "Fully Paid"
export const mandateSuccessfulPaidTotals = mockPayments.reduce((acc, payment) => {
  if (payment.status !== 'Successful') return acc;
  const id = payment.mandate.id;
  const current = acc[id] || 0;
  acc[id] = current + parseInt(payment.amount, 10);
  return acc;
}, {});
