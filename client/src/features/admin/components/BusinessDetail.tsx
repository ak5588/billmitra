import React, { useState, useEffect, useCallback } from 'react';
import { MIN_PASSWORD_LENGTH } from '../../../constants';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { adminService, getAssetUrl } from '../services/adminService';
import { ActivityLogList } from './ActivityLogList';
import { DocumentSequenceConfig } from './DocumentSequenceConfig';
import { BusinessTemplateAssignment } from './BusinessTemplateAssignment';
import {
  generateTemporaryPassword,
  type AssetKind,
  type BusinessDetailDTO,
  type CompanyDetails,
  type DocumentDefaults,
  type RegistrationCategory,
  type TaxMode,
} from '../types';

interface BusinessDetailProps {
  businessId: string;
  onBack: () => void;
}

const inputCls =
  'mt-1 w-full px-3 py-2 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-primary';

const ASSET_SLOTS: { kind: AssetKind; label: string; field: keyof BusinessDetailDTO['branding'] }[] = [
  { kind: 'logo', label: 'Company Logo', field: 'logoAssetId' },
  { kind: 'signature', label: 'Authorized Signature', field: 'signatureAssetId' },
  { kind: 'stamp', label: 'Company Stamp', field: 'stampAssetId' },
  { kind: 'payment_qr', label: 'Payment QR Image', field: 'paymentQrAssetId' },
];

export const BusinessDetail: React.FC<BusinessDetailProps> = ({ businessId, onBack }) => {
  const [business, setBusiness] = useState<BusinessDetailDTO | null>(null);
  const [company, setCompany] = useState<CompanyDetails | null>(null);
  const [documentDefaults, setDocumentDefaults] = useState<DocumentDefaults | null>(null);
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [activityRefreshKey, setActivityRefreshKey] = useState(0);

  const [statusDialog, setStatusDialog] = useState<'active' | 'suspended' | null>(null);
  const [statusReason, setStatusReason] = useState('');

  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [tempPassword, setTempPassword] = useState('');

  const syncFromDto = useCallback((dto: BusinessDetailDTO) => {
    setBusiness(dto);
    setCompany(dto.company);
    setDocumentDefaults(dto.documentDefaults);
    setOwnerName(dto.owner?.name || '');
    setOwnerEmail(dto.owner?.email || '');
  }, []);

  const loadBusiness = useCallback(async () => {
    setIsLoading(true);
    setNotice(null);
    try {
      const { business: dto } = await adminService.getBusiness(businessId);
      syncFromDto(dto);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load business details.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [businessId, syncFromDto]);

  useEffect(() => {
    void loadBusiness();
  }, [loadBusiness]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business || !company || !documentDefaults || busyAction) return;
    setBusyAction('profile');
    setNotice(null);
    try {
      const res = await adminService.updateProfile(
        business.id,
        { ...company, documentDefaults },
        business.revision
      );
      syncFromDto(res.business);
      setActivityRefreshKey((k) => k + 1);
      setNotice({ type: 'success', text: 'Company profile updated successfully.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update company profile.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business || busyAction) return;
    setBusyAction('owner');
    setNotice(null);
    try {
      const res = await adminService.updateOwner(
        business.id,
        { name: ownerName.trim(), email: ownerEmail.trim().toLowerCase() },
        business.revision
      );
      syncFromDto(res.business);
      setActivityRefreshKey((k) => k + 1);
      setNotice({ type: 'success', text: 'Owner information updated.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update owner information.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleVisibility = async () => {
    if (!business || busyAction) return;
    setBusyAction('visibility');
    setNotice(null);
    try {
      const res = await adminService.updateVisibility(
        business.id,
        !business.visibility.showCompanyProfile,
        business.revision
      );
      syncFromDto(res.business);
      setActivityRefreshKey((k) => k + 1);
      setNotice({
        type: 'success',
        text: `Company profile page is now ${res.business.visibility.showCompanyProfile ? 'visible' : 'hidden'} to the owner.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update visibility.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmStatus = async () => {
    if (!business || !statusDialog || busyAction) return;
    setBusyAction('status');
    setNotice(null);
    try {
      const res = await adminService.updateStatus(
        business.id,
        statusDialog,
        statusReason.trim(),
        business.revision
      );
      syncFromDto(res.business);
      setActivityRefreshKey((k) => k + 1);
      setStatusDialog(null);
      setStatusReason('');
      setNotice({
        type: 'success',
        text:
          statusDialog === 'suspended'
            ? 'Business suspended and all owner sessions revoked.'
            : 'Business reactivated. Owner must sign in again.',
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update status.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmResetPassword = async () => {
    if (!business || busyAction) return;
    if (tempPassword.length < MIN_PASSWORD_LENGTH) {
      setNotice({
        type: 'error',
        text: `Temporary password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
      });
      return;
    }
    setBusyAction('reset');
    setNotice(null);
    try {
      const res = await adminService.resetOwnerPassword(
        business.id,
        tempPassword,
        business.revision
      );
      setResetDialogOpen(false);
      setTempPassword('');
      await loadBusiness();
      setActivityRefreshKey((k) => k + 1);
      setNotice({ type: 'success', text: res.message });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to reset owner password.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAssetUpload = async (kind: AssetKind, file: File | undefined) => {
    if (!file || !business || busyAction) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setNotice({ type: 'error', text: 'Only PNG, JPEG, and WebP images are allowed.' });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setNotice({ type: 'error', text: 'Image must be 2 MiB or smaller.' });
      return;
    }

    setBusyAction(`asset-${kind}`);
    setNotice(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read image file.'));
        reader.readAsDataURL(file);
      });
      await adminService.uploadAsset(business.id, kind, dataUrl);
      await loadBusiness();
      setActivityRefreshKey((k) => k + 1);
      setNotice({ type: 'success', text: `${kind.replace('_', ' ')} image updated.` });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to upload image.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  if (isLoading || !business || !company || !documentDefaults) {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onBack} className="text-sm text-primary hover:underline">
          ← Back to Businesses
        </button>
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow p-8 text-center text-sm text-gray-500">
          {isLoading ? 'Loading business details...' : notice?.text || 'Business not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="text-sm text-primary hover:underline mb-1 inline-block"
          >
            ← Back to Businesses
          </button>
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-3 flex-wrap">
            <span>{business.company.name}</span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                business.status === 'active'
                  ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300'
                  : business.status === 'suspended'
                    ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
              }`}
            >
              {business.status}
            </span>
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            ID: <span className="font-mono">{business.id}</span> • Revision: {business.revision}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleToggleVisibility()}
            className="px-3 py-2 text-xs font-semibold rounded-md border border-gray-300 dark:border-gray-600 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-50"
          >
            Profile: {business.visibility.showCompanyProfile ? 'Visible' : 'Hidden'} (Toggle)
          </button>
          {business.status === 'active' ? (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => setStatusDialog('suspended')}
              className="px-3 py-2 text-xs font-semibold rounded-md bg-red-600 hover:bg-red-700 text-white disabled:opacity-50"
            >
              Suspend Business
            </button>
          ) : (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => setStatusDialog('active')}
              className="px-3 py-2 text-xs font-semibold rounded-md bg-green-600 hover:bg-green-700 text-white disabled:opacity-50"
            >
              Reactivate Business
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          className={`p-3 rounded-md text-sm border ${
            notice.type === 'error'
              ? 'bg-red-50 dark:bg-red-900/30 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300'
              : 'bg-green-50 dark:bg-green-900/30 border-green-200 dark:border-green-800 text-green-700 dark:text-green-300'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Company Profile Form */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white dark:bg-gray-800 rounded-xl shadow p-6 space-y-6"
      >
        <div className="flex items-center justify-between border-b dark:border-gray-700 pb-3">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
            Company Profile Configuration
          </h3>
          <button
            type="submit"
            disabled={busyAction !== null}
            className="px-4 py-2 text-sm font-semibold rounded-md bg-primary hover:bg-primary-dark text-white disabled:opacity-60"
          >
            {busyAction === 'profile' ? 'Saving...' : 'Save Company Profile'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ed-name" className="block text-sm font-medium">
              Company Name
            </label>
            <input
              id="ed-name"
              type="text"
              required
              value={company.name}
              onChange={(e) => setCompany((c) => (c ? { ...c, name: e.target.value } : c))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-trade" className="block text-sm font-medium">
              Trade Name
            </label>
            <input
              id="ed-trade"
              type="text"
              value={company.tradeName}
              onChange={(e) => setCompany((c) => (c ? { ...c, tradeName: e.target.value } : c))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-type" className="block text-sm font-medium">
              Business Type
            </label>
            <input
              id="ed-type"
              type="text"
              value={company.businessType}
              onChange={(e) => setCompany((c) => (c ? { ...c, businessType: e.target.value } : c))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-contact" className="block text-sm font-medium">
              Contact Person
            </label>
            <input
              id="ed-contact"
              type="text"
              value={company.contactPerson}
              onChange={(e) =>
                setCompany((c) => (c ? { ...c, contactPerson: e.target.value } : c))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-mobile" className="block text-sm font-medium">
              Mobile
            </label>
            <input
              id="ed-mobile"
              type="tel"
              value={company.mobile}
              onChange={(e) => setCompany((c) => (c ? { ...c, mobile: e.target.value } : c))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-whatsapp" className="block text-sm font-medium">
              WhatsApp
            </label>
            <input
              id="ed-whatsapp"
              type="tel"
              value={company.whatsapp}
              onChange={(e) => setCompany((c) => (c ? { ...c, whatsapp: e.target.value } : c))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-email" className="block text-sm font-medium">
              Company Email
            </label>
            <input
              id="ed-email"
              type="email"
              value={company.email}
              onChange={(e) => setCompany((c) => (c ? { ...c, email: e.target.value } : c))}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-website" className="block text-sm font-medium">
              Website
            </label>
            <input
              id="ed-website"
              type="url"
              value={company.website}
              onChange={(e) => setCompany((c) => (c ? { ...c, website: e.target.value } : c))}
              className={inputCls}
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="ed-line1" className="block text-sm font-medium">
              Address Line 1
            </label>
            <input
              id="ed-line1"
              type="text"
              value={company.address.line1}
              onChange={(e) =>
                setCompany((c) =>
                  c ? { ...c, address: { ...c.address, line1: e.target.value } } : c
                )
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-city" className="block text-sm font-medium">
              City
            </label>
            <input
              id="ed-city"
              type="text"
              value={company.address.city}
              onChange={(e) =>
                setCompany((c) =>
                  c ? { ...c, address: { ...c.address, city: e.target.value } } : c
                )
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-state" className="block text-sm font-medium">
              State
            </label>
            <input
              id="ed-state"
              type="text"
              value={company.address.state}
              onChange={(e) =>
                setCompany((c) =>
                  c ? { ...c, address: { ...c.address, state: e.target.value } } : c
                )
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-pin" className="block text-sm font-medium">
              PIN Code
            </label>
            <input
              id="ed-pin"
              type="text"
              value={company.address.pinCode}
              onChange={(e) =>
                setCompany((c) =>
                  c ? { ...c, address: { ...c.address, pinCode: e.target.value } } : c
                )
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-taxmode" className="block text-sm font-medium">
              Default Tax Mode
            </label>
            <select
              id="ed-taxmode"
              value={company.tax.defaultTaxMode}
              onChange={(e) =>
                setCompany((c) =>
                  c ? { ...c, tax: { ...c.tax, defaultTaxMode: e.target.value as TaxMode } } : c
                )
              }
              className={inputCls}
            >
              <option value="non_gst">Non-GST</option>
              <option value="gst">GST</option>
            </select>
          </div>
          <div>
            <label htmlFor="ed-gstin" className="block text-sm font-medium">
              GSTIN
            </label>
            <input
              id="ed-gstin"
              type="text"
              maxLength={15}
              value={company.tax.gstin}
              onChange={(e) =>
                setCompany((c) =>
                  c ? { ...c, tax: { ...c.tax, gstin: e.target.value.toUpperCase() } } : c
                )
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-pan" className="block text-sm font-medium">
              PAN
            </label>
            <input
              id="ed-pan"
              type="text"
              maxLength={10}
              value={company.tax.pan}
              onChange={(e) =>
                setCompany((c) =>
                  c ? { ...c, tax: { ...c.tax, pan: e.target.value.toUpperCase() } } : c
                )
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-reg-cat" className="block text-sm font-medium">
              Tax Registration Category
            </label>
            <select
              id="ed-reg-cat"
              value={company.tax.registrationCategory ?? ''}
              onChange={(e) =>
                setCompany((c) =>
                  c
                    ? {
                        ...c,
                        tax: {
                          ...c.tax,
                          registrationCategory:
                            e.target.value === ''
                              ? null
                              : (e.target.value as RegistrationCategory),
                        },
                      }
                    : c
                )
              }
              className={inputCls}
            >
              <option value="">Not configured (blocks issuance)</option>
              <option value="unregistered">Unregistered</option>
              <option value="regular_gst">Regular GST</option>
              <option value="composition">Composition (Deferred)</option>
            </select>
          </div>
          <div>
            <label htmlFor="ed-reg-state" className="block text-sm font-medium">
              GST State/UT Code (2 digits)
            </label>
            <input
              id="ed-reg-state"
              type="text"
              maxLength={2}
              placeholder="e.g. 27"
              value={company.tax.registrationStateCode ?? ''}
              onChange={(e) =>
                setCompany((c) =>
                  c
                    ? {
                        ...c,
                        tax: { ...c.tax, registrationStateCode: e.target.value.trim() },
                      }
                    : c
                )
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-permitted-modes" className="block text-sm font-medium">
              Permitted Document Modes
            </label>
            <select
              id="ed-permitted-modes"
              value={(company.tax.permittedTaxModes ?? []).slice().sort().join(',')}
              onChange={(e) => {
                const raw = e.target.value;
                const modes: TaxMode[] = raw ? (raw.split(',') as TaxMode[]) : [];
                setCompany((c) =>
                  c ? { ...c, tax: { ...c.tax, permittedTaxModes: modes } } : c
                );
              }}
              className={inputCls}
            >
              <option value="">Not configured (blocks issuance)</option>
              <option value="non_gst">Non-GST Only</option>
              <option value="gst">GST Only</option>
              <option value="gst,non_gst">Both GST &amp; Non-GST</option>
            </select>
          </div>
          <div>
            <label htmlFor="ed-permitted-rates" className="block text-sm font-medium">
              Permitted GST Rates (comma-separated)
            </label>
            <input
              id="ed-permitted-rates"
              type="text"
              placeholder="e.g. 0, 5, 12, 18, 28"
              value={(company.tax.permittedGstRates ?? []).join(', ')}
              onChange={(e) => {
                const rates = e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
                setCompany((c) =>
                  c ? { ...c, tax: { ...c.tax, permittedGstRates: rates } } : c
                );
              }}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-bank" className="block text-sm font-medium">
              Bank Name
            </label>
            <input
              id="ed-bank"
              type="text"
              value={company.banking.bankName}
              onChange={(e) =>
                setCompany((c) =>
                  c ? { ...c, banking: { ...c.banking, bankName: e.target.value } } : c
                )
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-acct" className="block text-sm font-medium">
              Account Number
            </label>
            <input
              id="ed-acct"
              type="text"
              value={company.banking.accountNumber}
              onChange={(e) =>
                setCompany((c) =>
                  c ? { ...c, banking: { ...c.banking, accountNumber: e.target.value } } : c
                )
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-ifsc" className="block text-sm font-medium">
              IFSC
            </label>
            <input
              id="ed-ifsc"
              type="text"
              maxLength={11}
              value={company.banking.ifsc}
              onChange={(e) =>
                setCompany((c) =>
                  c ? { ...c, banking: { ...c.banking, ifsc: e.target.value.toUpperCase() } } : c
                )
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-upi" className="block text-sm font-medium">
              UPI ID
            </label>
            <input
              id="ed-upi"
              type="text"
              value={company.banking.upiId}
              onChange={(e) =>
                setCompany((c) =>
                  c ? { ...c, banking: { ...c.banking, upiId: e.target.value } } : c
                )
              }
              className={inputCls}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t dark:border-gray-700">
          <div>
            <label htmlFor="ed-inv-terms" className="block text-sm font-medium">
              Invoice Default Terms
            </label>
            <textarea
              id="ed-inv-terms"
              rows={2}
              value={documentDefaults.invoiceTerms}
              onChange={(e) =>
                setDocumentDefaults((d) => (d ? { ...d, invoiceTerms: e.target.value } : d))
              }
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-inv-notes" className="block text-sm font-medium">
              Invoice Default Notes
            </label>
            <textarea
              id="ed-inv-notes"
              rows={2}
              value={documentDefaults.invoiceNotes}
              onChange={(e) =>
                setDocumentDefaults((d) => (d ? { ...d, invoiceNotes: e.target.value } : d))
              }
              className={inputCls}
            />
          </div>
        </div>
      </form>

      {/* Branding Assets */}
      <section className="bg-white dark:bg-gray-800 rounded-xl shadow p-6 space-y-4">
        <div className="border-b dark:border-gray-700 pb-3">
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white">
            Branding Assets (MongoDB Versioned)
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            PNG, JPEG, or WebP only (max 2 MiB upload; normalized to ≤ 512 KiB, 1600 px). Previous
            versions are preserved.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {ASSET_SLOTS.map(({ kind, label, field }) => {
            const assetId = business.branding[field];
            return (
              <div
                key={kind}
                className="border dark:border-gray-700 rounded-lg p-3 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <p className="text-sm font-medium text-gray-900 dark:text-white">{label}</p>
                  <div className="h-24 rounded bg-gray-100 dark:bg-gray-700 flex items-center justify-center overflow-hidden p-1">
                    {assetId ? (
                      <img
                        src={getAssetUrl(assetId)}
                        alt={label}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-xs text-gray-400">Not uploaded</span>
                    )}
                  </div>
                </div>
                <label className="block">
                  <span className="sr-only">Upload {label}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={busyAction !== null}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      void handleAssetUpload(kind, file);
                      e.target.value = '';
                    }}
                    className="block w-full text-xs text-gray-500 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-primary/10 file:text-primary hover:file:bg-primary/20"
                  />
                </label>
              </div>
            );
          })}
        </div>
      </section>

      {/* Owner Account Management */}
      <section className="bg-white dark:bg-gray-800 rounded-xl shadow p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b dark:border-gray-700 pb-3">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">Owner Account</h3>
            {business.owner?.mustChangePassword && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Owner must change their temporary password at next login.
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => {
              setTempPassword(generateTemporaryPassword());
              setResetDialogOpen(true);
            }}
            className="px-3 py-2 text-xs font-semibold rounded-md bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50"
          >
            Reset Owner Password
          </button>
        </div>

        <form onSubmit={handleSaveOwner} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div>
            <label htmlFor="ed-owner-name" className="block text-sm font-medium">
              Owner Name
            </label>
            <input
              id="ed-owner-name"
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="ed-owner-email" className="block text-sm font-medium">
              Owner Email
            </label>
            <input
              id="ed-owner-email"
              type="email"
              required
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <button
              type="submit"
              disabled={busyAction !== null}
              className="w-full md:w-auto px-4 py-2 text-sm font-semibold rounded-md bg-primary hover:bg-primary-dark text-white disabled:opacity-60"
            >
              {busyAction === 'owner' ? 'Saving...' : 'Update Owner Info'}
            </button>
          </div>
        </form>
      </section>

      {/* Document Template Assignments */}
      <BusinessTemplateAssignment
        businessId={business.id}
        businessRevision={business.revision}
        assignedTemplates={
          business.assignedTemplates || { invoice: null, quotation: null, challan: null }
        }
        onUpdated={() => {
          void loadBusiness();
          setActivityRefreshKey((k) => k + 1);
        }}
      />

      {/* Initial Financial-Year Numbering Configuration */}
      <DocumentSequenceConfig
        businessId={business.id}
        onConfigured={() => setActivityRefreshKey((k) => k + 1)}
      />

      {/* Scoped Activity History */}
      <ActivityLogList key={activityRefreshKey} businessId={business.id} />

      <ConfirmDialog
        open={statusDialog !== null}
        title={statusDialog === 'suspended' ? 'Suspend Business' : 'Reactivate Business'}
        description={
          statusDialog === 'suspended'
            ? `Suspending "${business.company.name}" will immediately revoke all owner sessions and block login.`
            : `Reactivating "${business.company.name}" allows the owner to sign in again. Previously revoked sessions remain invalid.`
        }
        confirmLabel={statusDialog === 'suspended' ? 'Suspend Now' : 'Reactivate'}
        variant={statusDialog === 'suspended' ? 'danger' : 'primary'}
        isBusy={busyAction === 'status'}
        onCancel={() => {
          setStatusDialog(null);
          setStatusReason('');
        }}
        onConfirm={() => void handleConfirmStatus()}
      >
        <div>
          <label htmlFor="status-reason" className="block text-xs font-medium text-gray-700 dark:text-gray-300">
            Reason (optional)
          </label>
          <input
            id="status-reason"
            type="text"
            value={statusReason}
            onChange={(e) => setStatusReason(e.target.value)}
            placeholder="e.g. Account review"
            className={inputCls}
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={resetDialogOpen}
        title="Reset Owner Password"
        description="This revokes all active sessions for the owner and forces a password change at their next login. Copy this temporary password before confirming — it cannot be viewed again."
        confirmLabel="Confirm Reset"
        variant="danger"
        isBusy={busyAction === 'reset'}
        onCancel={() => {
          setResetDialogOpen(false);
          setTempPassword('');
        }}
        onConfirm={() => void handleConfirmResetPassword()}
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="reset-temp-pass" className="text-xs font-medium">
              Temporary Password (min {MIN_PASSWORD_LENGTH} chars)
            </label>
            <button
              type="button"
              onClick={() => setTempPassword(generateTemporaryPassword())}
              className="text-xs text-primary hover:underline"
            >
              Regenerate
            </button>
          </div>
          <input
            id="reset-temp-pass"
            type="text"
            value={tempPassword}
            onChange={(e) => setTempPassword(e.target.value)}
            className={inputCls}
          />
        </div>
      </ConfirmDialog>
    </div>
  );
};
