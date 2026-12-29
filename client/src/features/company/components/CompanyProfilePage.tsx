import React, { useEffect, useState, useCallback } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import type { BusinessOutletContext } from '../../../layouts/BusinessLayout';
import { getAssetUrl } from '../../admin/services/adminService';
import { companyService, type OwnerCompanyProfileDTO } from '../services/companyService';
import { ApiError } from '../../../services/api';
import { ErrorState, LoadingState, PageHeader } from '../../../components/ui/FeedbackStates';

export const CompanyProfilePage: React.FC = () => {
  const { businessContext, refreshBusinessContext } = useOutletContext<BusinessOutletContext>();
  const [profile, setProfile] = useState<OwnerCompanyProfileDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isHidden, setIsHidden] = useState(!businessContext.showCompanyProfile);

  const loadProfile = useCallback(async () => {
    if (!businessContext.showCompanyProfile) {
      setProfile(null);
      setIsHidden(true);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    setIsHidden(false);
    try {
      const data = await companyService.getProfile();
      setProfile(data);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PROFILE_HIDDEN') {
        setProfile(null);
        setIsHidden(true);
        void refreshBusinessContext();
        return;
      }
      setError(err instanceof Error ? err.message : 'Failed to load company profile.');
    } finally {
      setIsLoading(false);
    }
  }, [businessContext.showCompanyProfile, refreshBusinessContext]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  if (isHidden) {
    return (
      <div className="space-y-6">
        <PageHeader title="Company Profile" />
        <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-6 space-y-3">
          <p className="text-base font-semibold text-[var(--bm-text)]">Access Restricted</p>
          <p className="text-sm text-[var(--bm-text-secondary)]">
            Company profile visibility is currently disabled by your administrator.
          </p>
          <Link
            to="/dashboard"
            className="inline-flex text-sm font-medium text-[var(--bm-primary)] hover:underline"
          >
            Return to Workspace
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company Profile"
        subtitle="Read-only details managed by your BillMitra administrator."
      />

      {error && <ErrorState message={error} onRetry={() => void loadProfile()} />}

      <div className="bg-[var(--bm-surface)] border border-[var(--bm-border)] rounded-xl p-6 space-y-6">
        {isLoading ? (
          <LoadingState message="Loading company profile..." />
        ) : !profile ? (
          <p className="text-sm text-[var(--bm-text-muted)]">Company profile unavailable.</p>
        ) : (
          <>
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-[var(--bm-text-muted)]">Company Name</dt>
                <dd className="font-semibold text-[var(--bm-text)]">{profile.company.name || '—'}</dd>
              </div>
              <div>
                <dt className="text-[var(--bm-text-muted)]">Trade Name</dt>
                <dd className="text-[var(--bm-text)]">{profile.company.tradeName || '—'}</dd>
              </div>
              <div>
                <dt className="text-[var(--bm-text-muted)]">Mobile / WhatsApp</dt>
                <dd className="text-[var(--bm-text)]">
                  {profile.company.mobile || '—'}
                  {profile.company.whatsapp ? ` / ${profile.company.whatsapp}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--bm-text-muted)]">Company Email</dt>
                <dd className="text-[var(--bm-text)] break-all">{profile.company.email || '—'}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[var(--bm-text-muted)]">Address</dt>
                <dd className="text-[var(--bm-text)]">
                  {[
                    profile.company.address.line1,
                    profile.company.address.line2,
                    profile.company.address.city,
                    profile.company.address.district,
                    profile.company.address.state,
                    profile.company.address.pinCode,
                    profile.company.address.country,
                  ]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--bm-text-muted)]">GSTIN</dt>
                <dd className="font-mono text-[var(--bm-text)]">{profile.company.tax.gstin || '—'}</dd>
              </div>
              <div>
                <dt className="text-[var(--bm-text-muted)]">PAN</dt>
                <dd className="font-mono text-[var(--bm-text)]">{profile.company.tax.pan || '—'}</dd>
              </div>
              <div>
                <dt className="text-[var(--bm-text-muted)]">Bank</dt>
                <dd className="text-[var(--bm-text)]">{profile.company.banking.bankName || '—'}</dd>
              </div>
              <div>
                <dt className="text-[var(--bm-text-muted)]">IFSC / UPI</dt>
                <dd className="font-mono text-[var(--bm-text)] break-all">
                  {profile.company.banking.ifsc || '—'}
                  {profile.company.banking.upiId ? ` • ${profile.company.banking.upiId}` : ''}
                </dd>
              </div>
            </dl>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-[var(--bm-border)]">
              {(
                [
                  ['Logo', profile.branding.logoAssetId],
                  ['Signature', profile.branding.signatureAssetId],
                  ['Stamp', profile.branding.stampAssetId],
                  ['Payment QR', profile.branding.paymentQrAssetId],
                ] as const
              ).map(([label, assetId]) => (
                <div key={label} className="space-y-1.5">
                  <p className="text-xs font-medium text-[var(--bm-text-muted)]">{label}</p>
                  <div className="h-24 rounded-lg border border-[var(--bm-border)] bg-[var(--bm-surface-muted)] flex items-center justify-center p-2 overflow-hidden">
                    {assetId ? (
                      <img
                        src={getAssetUrl(assetId)}
                        alt={label}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-xs text-[var(--bm-text-muted)]">None</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
