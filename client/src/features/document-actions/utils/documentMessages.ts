import type { DocumentStatus, DocumentType } from '../../invoice-drafts/types';

export function buildDefaultShareMessage(params: {
  type: DocumentType;
  status: DocumentStatus;
  businessName?: string | null;
  documentNumber?: string | null;
}): { subject: string; message: string } {
  const isDraft = params.status !== 'issued';
  const biz = (params.businessName || '').trim() || 'Our Business';
  const cleanNo =
    !isDraft && params.documentNumber && params.documentNumber.trim()
      ? params.documentNumber.trim()
      : '';

  if (params.type === 'quotation') {
    if (isDraft) {
      return {
        subject: `Draft Quotation — ${biz}`,
        message: [
          'Hello,',
          '',
          'Please find attached our draft quotation for your review.',
          '',
          'This document is a draft and has not been officially issued.',
          '',
          'Regards,',
          biz,
        ].join('\n'),
      };
    }
    return {
      subject: cleanNo ? `Quotation ${cleanNo} — ${biz}` : `Quotation — ${biz}`,
      message: [
        'Hello,',
        '',
        cleanNo
          ? `Please find attached Quotation ${cleanNo} for your review.`
          : 'Please find attached our quotation for your review.',
        '',
        'Kindly review the details and let us know if you require any further information.',
        '',
        'Regards,',
        biz,
      ].join('\n'),
    };
  }

  if (params.type === 'challan') {
    if (isDraft) {
      return {
        subject: `Draft Delivery Challan — ${biz}`,
        message: [
          'Hello,',
          '',
          'Please find attached the draft delivery challan for your reference.',
          '',
          'This document is a draft and has not been officially issued.',
          '',
          'Regards,',
          biz,
        ].join('\n'),
      };
    }
    return {
      subject: cleanNo ? `Delivery Challan ${cleanNo} — ${biz}` : `Delivery Challan — ${biz}`,
      message: [
        'Hello,',
        '',
        cleanNo
          ? `Please find attached Delivery Challan ${cleanNo} for your reference.`
          : 'Please find attached the delivery challan for your reference.',
        '',
        'Regards,',
        biz,
      ].join('\n'),
    };
  }

  if (isDraft) {
    return {
      subject: `Draft Invoice — ${biz}`,
      message: [
        'Hello,',
        '',
        'Please find attached the draft invoice for your review.',
        '',
        'This document is a draft and has not been officially issued.',
        '',
        'Regards,',
        biz,
      ].join('\n'),
    };
  }

  return {
    subject: cleanNo ? `Invoice ${cleanNo} — ${biz}` : `Invoice — ${biz}`,
    message: [
      'Hello,',
      '',
      cleanNo
        ? `Please find attached Invoice ${cleanNo} for your reference.`
        : 'Please find attached the invoice for your reference.',
      '',
      'Regards,',
      biz,
    ].join('\n'),
  };
}

export function buildWhatsAppChatUrl(waDigits: string, message: string): string {
  const cleanDigits = waDigits.replace(/\D/g, '');
  const cleanMsg = String(message ?? '').replace(/\0/g, '');
  return `https://wa.me/${cleanDigits}?text=${encodeURIComponent(cleanMsg)}`;
}

export function buildMailtoUrl(email: string, subject: string, message: string): string {
  const cleanEmail = encodeURIComponent(email.trim());
  const cleanSubject = encodeURIComponent(String(subject ?? '').replace(/[\r\n\0]+/g, ' ').trim());
  const cleanBody = encodeURIComponent(String(message ?? '').replace(/\0/g, ''));
  return `mailto:${cleanEmail}?subject=${cleanSubject}&body=${cleanBody}`;
}
