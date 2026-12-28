import React, { useState, useRef } from 'react';
import { MIN_PASSWORD_LENGTH } from '../../../constants';
import { adminService } from '../services/adminService';
import {
  createEmptyCompanyDetails,
  createEmptyDocumentDefaults,
  generateTemporaryPassword,
  type BusinessDetailDTO,
  type CompanyDetails,
  type DocumentDefaults,
  type TaxMode,
} from '../types';

interface CreateBusinessFormProps {
  onCancel: () => void;
  onCreated: (business: BusinessDetailDTO) => void;
}

const inputCls =
  'mt-1 w-full px-3 py-2 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-primary';

export const CreateBusinessForm: React.FC<CreateBusinessFormProps> = ({
  onCancel,
  onCreated,
}) => {
  const [company, setCompany] = useState<CompanyDetails>(createEmptyCompanyDetails);
  const [documentDefaults, setDocumentDefaults] = useState<DocumentDefaults>(
    createEmptyDocumentDefaults
  );
  const [showCompanyProfile, setShowCompanyProfile] = useState(true);
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isReviewStep, setIsReviewStep] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>(window.crypto.randomUUID());
  const lastPayloadSigRef = useRef<string | null>(null);

  const nameRef = useRef<HTMLInputElement>(null);
  const ownerEmailRef = useRef<HTMLInputElement>(null);
  const tempPasswordRef = useRef<HTMLInputElement>(null);

  const validateBeforeReview = (): boolean => {
    setError(null);
    if (!company.name.trim()) {
      setError('Company name is required.');
      nameRef.current?.focus();
      return false;
    }
    if (!ownerEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail.trim())) {
      setError('A valid owner email address is required.');
      ownerEmailRef.current?.focus();
      return false;
    }
    if (temporaryPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`Temporary password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      tempPasswordRef.current?.focus();
      return false;
    }
    return true;
  };

  const handleReview = (e: React.FormEvent) => {
    e.preventDefault();
    if (validateBeforeReview()) {
      setIsReviewStep(true);
    }
  };

  const isDirty = Boolean(
    company.name.trim() ||
      company.tradeName.trim() ||
      company.mobile.trim() ||
      company.email.trim() ||
      company.address.line1.trim() ||
      ownerName.trim() ||
      ownerEmail.trim() ||
      temporaryPassword
  );

  const handleSafeCancel = () => {
    if (isDirty && !window.confirm('You have unsaved changes. Leave this form?')) {
      return;
    }
    onCancel();
  };

  const handleConfirmCreate = async () => {
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);

    // Keep the exact same Idempotency-Key when retrying the same logical onboarding
    // payload; rotate only if the admin edited the identity payload after an error.
    const currentSig = JSON.stringify({
      companyName: company.name.trim().toLowerCase(),
      ownerName: ownerName.trim(),
      ownerEmail: ownerEmail.trim().toLowerCase(),
      showCompanyProfile,
    });
    if (lastPayloadSigRef.current && lastPayloadSigRef.current !== currentSig) {
      idempotencyKeyRef.current = window.crypto.randomUUID();
    }
    lastPayloadSigRef.current = currentSig;

    try {
      const result = await adminService.createBusiness(
        {
          company: { ...company, documentDefaults },
          owner: {
            name: ownerName.trim(),
            email: ownerEmail.trim().toLowerCase(),
            temporaryPassword,
          },
          showCompanyProfile,
        },
        idempotencyKeyRef.current
      );
      onCreated(result.business);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create business.');
      setIsReviewStep(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isReviewStep) {
    return (
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow p-6 space-y-6">
        <div className="border-b dark:border-gray-700 pb-4">
          <h2 className="text-xl font-semibold text-gray-900 dark:text-white">
            Review & Confirm Business Onboarding
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Verify details before creating the business and its owner account. Branding images can
            be uploaded after creation.
          </p>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <dt className="text-gray-500 dark:text-gray-400">Company Name</dt>
            <dd className="font-semibold text-gray-900 dark:text-white">{company.name}</dd>
          </div>
          <div>
            <dt className="text-gray-500 dark:text-gray-400">Default Tax Mode</dt>
            <dd className="font-medium text-gray-900 dark:text-white uppercase">
              {company.tax.defaultTaxMode.replace('_', '-')}
            </dd>
          </div>
          <div>
            <dt className="text-gray-500 dark:text-gray-400">Owner Name</dt>
            <dd className="font-medium text-gray-900 dark:text-white">{ownerName || '—'}</dd>
          </div>
          <div>
            <dt className="text-gray-500 dark:text-gray-400">Owner Email</dt>
            <dd className="font-semibold text-gray-900 dark:text-white">
              {ownerEmail.trim().toLowerCase()}
            </dd>
          </div>
          <div>
            <dt className="text-gray-500 dark:text-gray-400">Company Profile Page</dt>
            <dd className="font-medium text-gray-900 dark:text-white">
              {showCompanyProfile ? 'Visible to owner' : 'Hidden from owner'}
            </dd>
          </div>
          <div>
            <dt className="text-gray-500 dark:text-gray-400">First Login</dt>
            <dd className="font-medium text-gray-900 dark:text-white">
              Temporary password change required
            </dd>
          </div>
        </dl>

        {error && (
          <div role="alert" className="p-3 rounded-md bg-red-50 dark:bg-red-900/30 text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-2 border-t dark:border-gray-700">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => setIsReviewStep(false)}
            className="px-4 py-2 rounded-md border border-gray-300 dark:border-gray-600 text-sm font-medium"
          >
            Back to Edit
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handleConfirmCreate()}
            className="px-5 py-2 rounded-md bg-primary hover:bg-primary-dark text-white text-sm font-semibold disabled:opacity-60"
          >
            {isSubmitting ? 'Provisioning...' : 'Confirm & Create Business'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleReview} className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-semibold text-gray-900 dark:text-white">
            Create New Business
          </h2>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Provisions one business and one dedicated owner account.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSafeCancel}
          className="px-3 py-2 text-sm rounded-md border border-gray-300 dark:border-gray-600"
        >
          Cancel
        </button>
      </div>

      {error && (
        <div role="alert" className="p-3 rounded-md bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* 1. Business Identity */}
      <section className="bg-white dark:bg-gray-800 rounded-xl shadow p-6 space-y-4">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white border-b dark:border-gray-700 pb-2">
          1. Business Identity
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cb-name" className="block text-sm font-medium">
              Company Name <span className="text-red-500">*</span>
            </label>
            <input
              ref={nameRef}
              id="cb-name"
              type="text"
              required
              value={company.name}
              onChange={(e) => setCompany((c) => ({ ...c, name: e.target.value }))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-trade" className="block text-sm font-medium">
              Trade Name
            </label>
            <input
              id="cb-trade"
              type="text"
              value={company.tradeName}
              onChange={(e) => setCompany((c) => ({ ...c, tradeName: e.target.value }))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-type" className="block text-sm font-medium">
              Business Type
            </label>
            <input
              id="cb-type"
              type="text"
              placeholder="e.g. Proprietorship, Pvt Ltd"
              value={company.businessType}
              onChange={(e) => setCompany((c) => ({ ...c, businessType: e.target.value }))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-contact" className="block text-sm font-medium">
              Contact Person
            </label>
            <input
              id="cb-contact"
              type="text"
              value={company.contactPerson}
              onChange={(e) => setCompany((c) => ({ ...c, contactPerson: e.target.value }))}
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* 2. Contact & Address */}
      <section className="bg-white dark:bg-gray-800 rounded-xl shadow p-6 space-y-4">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white border-b dark:border-gray-700 pb-2">
          2. Contacts & Address
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cb-mobile" className="block text-sm font-medium">
              Mobile Number
            </label>
            <input
              id="cb-mobile"
              type="tel"
              value={company.mobile}
              onChange={(e) => setCompany((c) => ({ ...c, mobile: e.target.value }))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-whatsapp" className="block text-sm font-medium">
              WhatsApp Number
            </label>
            <input
              id="cb-whatsapp"
              type="tel"
              value={company.whatsapp}
              onChange={(e) => setCompany((c) => ({ ...c, whatsapp: e.target.value }))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-email" className="block text-sm font-medium">
              Company Email
            </label>
            <input
              id="cb-email"
              type="email"
              value={company.email}
              onChange={(e) => setCompany((c) => ({ ...c, email: e.target.value }))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-website" className="block text-sm font-medium">
              Website
            </label>
            <input
              id="cb-website"
              type="url"
              placeholder="https://"
              value={company.website}
              onChange={(e) => setCompany((c) => ({ ...c, website: e.target.value }))}
              className={inputCls}
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="cb-line1" className="block text-sm font-medium">
              Address Line 1
            </label>
            <input
              id="cb-line1"
              type="text"
              value={company.address.line1}
              onChange={(e) =>
                setCompany((c) => ({ ...c, address: { ...c.address, line1: e.target.value } }))
              }
              className={inputCls}
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="cb-line2" className="block text-sm font-medium">
              Address Line 2
            </label>
            <input
              id="cb-line2"
              type="text"
              value={company.address.line2}
              onChange={(e) =>
                setCompany((c) => ({ ...c, address: { ...c.address, line2: e.target.value } }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-city" className="block text-sm font-medium">
              City
            </label>
            <input
              id="cb-city"
              type="text"
              value={company.address.city}
              onChange={(e) =>
                setCompany((c) => ({ ...c, address: { ...c.address, city: e.target.value } }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-state" className="block text-sm font-medium">
              State
            </label>
            <input
              id="cb-state"
              type="text"
              value={company.address.state}
              onChange={(e) =>
                setCompany((c) => ({ ...c, address: { ...c.address, state: e.target.value } }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-pin" className="block text-sm font-medium">
              PIN Code
            </label>
            <input
              id="cb-pin"
              type="text"
              value={company.address.pinCode}
              onChange={(e) =>
                setCompany((c) => ({ ...c, address: { ...c.address, pinCode: e.target.value } }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-country" className="block text-sm font-medium">
              Country
            </label>
            <input
              id="cb-country"
              type="text"
              value={company.address.country}
              onChange={(e) =>
                setCompany((c) => ({ ...c, address: { ...c.address, country: e.target.value } }))
              }
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* 3. Tax & Banking (Optional Display Fields) */}
      <section className="bg-white dark:bg-gray-800 rounded-xl shadow p-6 space-y-4">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white border-b dark:border-gray-700 pb-2">
          3. Tax & Banking Display Information (Optional)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="cb-gstin" className="block text-sm font-medium">
              GSTIN
            </label>
            <input
              id="cb-gstin"
              type="text"
              maxLength={15}
              value={company.tax.gstin}
              onChange={(e) =>
                setCompany((c) => ({
                  ...c,
                  tax: { ...c.tax, gstin: e.target.value.toUpperCase() },
                }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-pan" className="block text-sm font-medium">
              PAN
            </label>
            <input
              id="cb-pan"
              type="text"
              maxLength={10}
              value={company.tax.pan}
              onChange={(e) =>
                setCompany((c) => ({
                  ...c,
                  tax: { ...c.tax, pan: e.target.value.toUpperCase() },
                }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-taxmode" className="block text-sm font-medium">
              Default Tax Mode
            </label>
            <select
              id="cb-taxmode"
              value={company.tax.defaultTaxMode}
              onChange={(e) =>
                setCompany((c) => ({
                  ...c,
                  tax: { ...c.tax, defaultTaxMode: e.target.value as TaxMode },
                }))
              }
              className={inputCls}
            >
              <option value="non_gst">Non-GST</option>
              <option value="gst">GST</option>
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <div>
            <label htmlFor="cb-bank" className="block text-sm font-medium">
              Bank Name
            </label>
            <input
              id="cb-bank"
              type="text"
              value={company.banking.bankName}
              onChange={(e) =>
                setCompany((c) => ({ ...c, banking: { ...c.banking, bankName: e.target.value } }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-holder" className="block text-sm font-medium">
              Account Holder Name
            </label>
            <input
              id="cb-holder"
              type="text"
              value={company.banking.accountHolderName}
              onChange={(e) =>
                setCompany((c) => ({
                  ...c,
                  banking: { ...c.banking, accountHolderName: e.target.value },
                }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-acct" className="block text-sm font-medium">
              Account Number
            </label>
            <input
              id="cb-acct"
              type="text"
              value={company.banking.accountNumber}
              onChange={(e) =>
                setCompany((c) => ({
                  ...c,
                  banking: { ...c.banking, accountNumber: e.target.value },
                }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-ifsc" className="block text-sm font-medium">
              IFSC Code
            </label>
            <input
              id="cb-ifsc"
              type="text"
              maxLength={11}
              value={company.banking.ifsc}
              onChange={(e) =>
                setCompany((c) => ({
                  ...c,
                  banking: { ...c.banking, ifsc: e.target.value.toUpperCase() },
                }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-upi" className="block text-sm font-medium">
              UPI ID
            </label>
            <input
              id="cb-upi"
              type="text"
              value={company.banking.upiId}
              onChange={(e) =>
                setCompany((c) => ({ ...c, banking: { ...c.banking, upiId: e.target.value } }))
              }
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* 4. Visibility & Document Defaults */}
      <section className="bg-white dark:bg-gray-800 rounded-xl shadow p-6 space-y-4">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white border-b dark:border-gray-700 pb-2">
          4. Visibility & Document Defaults
        </h3>
        <label className="flex items-center gap-3 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={showCompanyProfile}
            onChange={(e) => setShowCompanyProfile(e.target.checked)}
            className="h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
          />
          <span>Allow owner to view the read-only Company Profile page</span>
        </label>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cb-inv-terms" className="block text-sm font-medium">
              Default Invoice Terms
            </label>
            <textarea
              id="cb-inv-terms"
              rows={2}
              value={documentDefaults.invoiceTerms}
              onChange={(e) =>
                setDocumentDefaults((d) => ({ ...d, invoiceTerms: e.target.value }))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-inv-notes" className="block text-sm font-medium">
              Default Invoice Notes
            </label>
            <textarea
              id="cb-inv-notes"
              rows={2}
              value={documentDefaults.invoiceNotes}
              onChange={(e) =>
                setDocumentDefaults((d) => ({ ...d, invoiceNotes: e.target.value }))
              }
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* 5. Owner Identity & Temporary Password */}
      <section className="bg-white dark:bg-gray-800 rounded-xl shadow p-6 space-y-4">
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white border-b dark:border-gray-700 pb-2">
          5. Owner Account & Temporary Password
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="cb-owner-name" className="block text-sm font-medium">
              Owner Name
            </label>
            <input
              id="cb-owner-name"
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="cb-owner-email" className="block text-sm font-medium">
              Owner Login Email <span className="text-red-500">*</span>
            </label>
            <input
              ref={ownerEmailRef}
              id="cb-owner-email"
              type="email"
              required
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="md:col-span-2">
            <div className="flex items-center justify-between">
              <label htmlFor="cb-temp-pass" className="block text-sm font-medium">
                Temporary Password (min {MIN_PASSWORD_LENGTH} chars){' '}
                <span className="text-red-500">*</span>
              </label>
              <button
                type="button"
                onClick={() => {
                  setTemporaryPassword(generateTemporaryPassword());
                  setShowPassword(true);
                }}
                className="text-xs font-medium text-primary hover:underline"
              >
                Generate strong password
              </button>
            </div>
            <div className="relative">
              <input
                ref={tempPasswordRef}
                id="cb-temp-pass"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={MIN_PASSWORD_LENGTH}
                autoComplete="new-password"
                value={temporaryPassword}
                onChange={(e) => setTemporaryPassword(e.target.value)}
                className={`${inputCls} pr-14`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 mt-1 px-3 text-xs text-gray-500"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Share this securely with the owner. They must change it upon first login.
            </p>
          </div>
        </div>
      </section>

      <div className="flex flex-col-reverse sm:flex-row justify-end gap-3">
        <button
          type="button"
          onClick={handleSafeCancel}
          className="px-4 py-2 rounded-md border border-gray-300 dark:border-gray-600 text-sm font-medium"
        >
          Cancel
        </button>
        <button
          type="submit"
          className="px-5 py-2.5 rounded-md bg-primary hover:bg-primary-dark text-white text-sm font-semibold"
        >
          Review & Continue
        </button>
      </div>
    </form>
  );
};
