import React from 'react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../../../components/ui/FeedbackStates';
import { ItemForm } from '../components/ItemForm';
import { itemService } from '../services/itemService';
import type { ItemInput } from '../types';

export const ItemCreatePage: React.FC = () => {
  const navigate = useNavigate();

  const handleSubmit = async (payload: ItemInput) => {
    const res = await itemService.create(payload);
    navigate(`/items/${res.item.id}`, { replace: true });
    return res.item;
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title="Add Item or Service"
        subtitle="Add a product, service, or job-work entry to your unified catalog."
      />
      <ItemForm mode="create" onSubmit={handleSubmit} onCancel={() => navigate('/items')} />
    </div>
  );
};
