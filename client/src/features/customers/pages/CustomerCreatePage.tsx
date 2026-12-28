import React from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../../../components/ui/FeedbackStates';
import { CustomerForm } from '../components/CustomerForm';
import { customerService } from '../services/customerService';
import type { CustomerInput } from '../types';

export const CustomerCreatePage: React.FC = () => {
  const navigate = useNavigate();

  const handleSubmit = async (payload: CustomerInput) => {
    const res = await customerService.create(payload);
    navigate(`/customers/${res.customer.id}`, { replace: true });
    return res.customer;
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title="Add Customer"
        subtitle="Only the customer name is required. Contact, tax, and address fields are optional."
      />
      <CustomerForm
        mode="create"
        onSubmit={handleSubmit}
        onCancel={() => navigate('/customers')}
      />
    </div>
  );
};
