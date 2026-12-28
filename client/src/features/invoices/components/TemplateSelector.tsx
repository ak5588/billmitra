import React from 'react';
import { TEMPLATE_LIST } from '../../../constants';
import type { TemplateId } from '../../../types';

interface TemplateSelectorProps {
  activeTemplate: TemplateId;
  onSelect: (template: TemplateId) => void;
}

export const TemplateSelector: React.FC<TemplateSelectorProps> = ({
  activeTemplate,
  onSelect,
}) => (
  <div className="flex flex-wrap items-center gap-2">
    {TEMPLATE_LIST.map((template) => (
      <button
        key={template.id}
        type="button"
        onClick={() => onSelect(template.id)}
        className={`px-3 py-2 text-sm rounded-lg transition-all flex items-center gap-2 border-2 ${
          activeTemplate === template.id
            ? 'border-primary bg-primary/10'
            : 'border-transparent bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600'
        }`}
      >
        <span className={`w-4 h-4 rounded-full ${template.swatchBg}`} />
        <span>{template.name}</span>
      </button>
    ))}
  </div>
);
