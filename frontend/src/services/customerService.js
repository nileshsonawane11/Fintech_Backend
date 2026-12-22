// Customer & KYC Service
import { apiRequest, BASE_URL, getAccessToken, generateUUID } from './api.js';

// Only use the current customer's profile. Display masks aren't valid form inputs.
export function applicationProfile(profile, customerId) {
  if (!customerId || profile?.customerId !== customerId) return null;
  const address = profile.customerAddress?.find(item => item.status === 'ACTIVE' && item.deliverable);
  const mobile = profile.mobileNumber || profile.mobile || profile.phone;
  return {
    fullName: profile.fullName || profile.name,
    dob: profile.dateOfBirth || profile.dob,
    gender: profile.gender,
    mobile: /^[6-9]\d{9}$/.test(mobile) ? mobile : '',
    email: /^[^*\s@]+@[^*\s@]+$/.test(profile.email || '') ? profile.email : '',
    pan: /^[A-Z]{5}\d{4}[A-Z]$/.test(profile.pan) ? profile.pan : '',
    address: address && {
      line1: address.addressLine1, city: address.city, state: address.state, pin: address.postalCode,
    },
  };
}

export function fillMissingProfileFields(form, record, edited) {
  if (!record) return form;
  const fields = {
    fullName: record.fullName, dob: record.dob, gender: record.gender,
    mobile: record.mobile, email: record.email, panNumber: record.pan,
    addressLine: record.address?.line1, city: record.address?.city,
    state: record.address?.state, pincode: record.address?.pin,
    nameOnCard: record.fullName?.slice(0, 21),
  };
  let next = form;
  for (const [key, value] of Object.entries(fields)) {
    if (!value || form[key] || edited.has(key)) continue;
    if (next === form) next = { ...form };
    next[key] = value;
  }
  return next;
}

const ALLOWED_DOCUMENT_TYPES = new Set([
  'PAN',
  'ADDRESS_PROOF',
  'IDENTITY_PROOF',
  'PASSPORT',
  'DRIVING_LICENCE',
  'VOTER_ID'
]);

export function mapDocumentType(rawType) {
  const upper = String(rawType || 'IDENTITY_PROOF').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (ALLOWED_DOCUMENT_TYPES.has(upper)) return upper;
  if (upper === 'AADHAAR' || upper === 'AADHAR' || upper === 'PHOTO') return 'IDENTITY_PROOF';
  if (upper.includes('ADDRESS') || upper.includes('UTILITY')) return 'ADDRESS_PROOF';
  if (upper.includes('PAN')) return 'PAN';
  return 'IDENTITY_PROOF';
}

export const customerService = {
  mapDocumentType,

  // Get Current Customer Profile (Section 3.1)
  async getProfile() {
    return apiRequest('/api/v1/customers/me');
  },

  // Provision / Update Applicant Profile
  async provisionApplicant(applicantData) {
    return apiRequest('/api/v1/customers/applicant', {
      method: 'POST',
      body: JSON.stringify(applicantData)
    });
  },

  // Submit KYC Application (Section 3.2)
  async submitKyc(kycData) {
    return apiRequest('/api/v1/customers/me/kyc', {
      method: 'POST',
      body: JSON.stringify(kycData)
    });
  },

  // Get KYC Status (Section 3.2)
  async getKycStatus() {
    return apiRequest('/api/v1/customers/me/kyc');
  },

  // List Uploaded KYC Documents
  async getKycDocuments() {
    return apiRequest('/api/v1/customers/me/kyc/documents');
  },

  // Delete KYC Document
  async deleteKycDocument(documentReferenceId) {
    return apiRequest(`/api/v1/customers/me/kyc/documents/${documentReferenceId}`, {
      method: 'DELETE'
    });
  },

  // Generate Secure Download URL for KYC Document
  async createDocumentDownloadUrl(documentReferenceId) {
    return apiRequest(`/api/v1/customers/me/kyc/documents/${documentReferenceId}/download-url`, {
      method: 'POST'
    });
  },

  // Fetch KYC Document binary directly via GET /content and return an object URL for preview
  async fetchDocumentPreview(documentReferenceId) {
    const resolvedUrl = `${BASE_URL}/api/v1/customers/me/kyc/documents/${encodeURIComponent(documentReferenceId)}/content`;
    const token = getAccessToken();
    const response = await fetch(resolvedUrl, {
      method: 'GET',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        'X-Correlation-Id': generateUUID()
      }
    });
    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw {
        status: response.status,
        code: errData?.code || 'DOWNLOAD_FAILED',
        detail: errData?.detail || errData?.message || 'Failed to load document preview'
      };
    }
    const blob = await response.blob();
    return {
      url: URL.createObjectURL(blob),
      mimeType: blob.type || '',
      isObjectUrl: true
    };
  },

  // Upload KYC Document metadata & obtain upload URL (Section 3.3)
  async requestDocumentUpload({ documentType, fileName, contentType, contentSizeBytes }) {
    return apiRequest('/api/v1/customers/me/kyc/documents', {
      method: 'POST',
      body: JSON.stringify({
        documentType: mapDocumentType(documentType),
        fileName,
        contentType,
        contentSizeBytes
      })
    });
  },

  // Upload KYC Document binary content (direct multipart endpoint)
  async uploadDocumentMultipart({ file, documentType, documentName }) {
    const token = getAccessToken();
    const mappedType = mapDocumentType(documentType);
    const resolvedName = documentName || file?.name || `${mappedType.toLowerCase()}.pdf`;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('documentType', mappedType);
    formData.append('documentName', resolvedName);

    const response = await fetch(`${BASE_URL}/api/v1/customers/me/kyc/documents/upload`, {
      method: 'POST',
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        'X-Correlation-Id': generateUUID()
      },
      body: formData
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      const firstErr = Array.isArray(errData?.errors) && errData.errors[0]?.message;
      throw {
        status: response.status,
        code: errData?.code || 'UPLOAD_FAILED',
        detail: firstErr || errData?.detail || errData?.message || 'Document upload failed'
      };
    }
    return response.json();
  },

  // Complete KYC Document Upload (Section 3.3)
  async completeDocumentUpload(documentReferenceId) {
    return apiRequest(`/api/v1/customers/me/kyc/documents/${documentReferenceId}/complete`, {
      method: 'POST'
    });
  },

  // Help & Support Tickets (Customer Service)
  async listSupportTickets({ status, category, q } = {}) {
    const params = new URLSearchParams();
    if (status && status !== 'ALL') params.set('status', status);
    if (category && category !== 'ALL') params.set('category', category);
    if (q && q.trim()) params.set('q', q.trim());
    const qs = params.toString();
    return apiRequest(`/api/v1/customers/me/support/tickets${qs ? `?${qs}` : ''}`);
  },

  async getSupportSummary() {
    return apiRequest('/api/v1/customers/me/support/tickets/summary');
  },

  async getSupportTicket(ticketNumber) {
    return apiRequest(`/api/v1/customers/me/support/tickets/${encodeURIComponent(ticketNumber)}`);
  },

  async createSupportTicket({
    category = 'OTHER',
    priority = 'MEDIUM',
    subject,
    description,
    relatedTransactionRef = null
  }) {
    return apiRequest('/api/v1/customers/me/support/tickets', {
      method: 'POST',
      body: JSON.stringify({
        category,
        priority,
        subject: String(subject || '').trim(),
        description: String(description || '').trim(),
        relatedTransactionRef: relatedTransactionRef ? String(relatedTransactionRef).trim() : null
      })
    });
  },

  async replySupportTicket(ticketNumber, { body }) {
    return apiRequest(`/api/v1/customers/me/support/tickets/${encodeURIComponent(ticketNumber)}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body: String(body || '').trim() })
    });
  },

  async closeSupportTicket(ticketNumber) {
    return apiRequest(`/api/v1/customers/me/support/tickets/${encodeURIComponent(ticketNumber)}/close`, {
      method: 'POST'
    });
  },

  async reopenSupportTicket(ticketNumber, { reason } = {}) {
    return apiRequest(`/api/v1/customers/me/support/tickets/${encodeURIComponent(ticketNumber)}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason ? String(reason).trim() : null })
    });
  },

  async submitSupportFeedback(ticketNumber, { rating, feedback }) {
    return apiRequest(`/api/v1/customers/me/support/tickets/${encodeURIComponent(ticketNumber)}/feedback`, {
      method: 'POST',
      body: JSON.stringify({
        rating: Number(rating),
        feedback: feedback ? String(feedback).trim() : null
      })
    });
  }
};
