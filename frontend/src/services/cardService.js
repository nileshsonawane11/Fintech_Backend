// Card Applications & Card Controls Service
import { apiRequest } from './api.js';

export const cardService = {
  // Get Public Card Catalog
  async getPublicCardProducts() {
    return apiRequest('/public/api/v1/card-products');
  },

  // Get Customer Cards (Section 7.2)
  async getCards() {
    return apiRequest('/api/v1/cards', {
      method: 'GET'
    });
  },

  // Get Customer Card Applications
  async getCardApplications() {
    return apiRequest('/api/v1/cards/applications', {
      method: 'GET'
    });
  },

  // Apply for Card (Section 7.1)
  async applyForCard({ cardType, cardName, productSlug, linkedAccountId, requestedLimit, deliveryAddressId, ...rest }) {
    if (!deliveryAddressId) throw new Error('A delivery address is required.');
    return apiRequest('/api/v1/cards/applications', {
      method: 'POST',
      body: JSON.stringify({
        cardType,
        cardName,
        productSlug,
        linkedAccountId,
        requestedLimit,
        deliveryAddressId,
        ...rest
      })
    });
  },

  // Block Card (Temporary or Permanent)
  async blockCard(cardId, { blockType = 'TEMPORARY', reason, remarks } = {}) {
    return apiRequest(`/api/v1/cards/${cardId}/block`, {
      method: 'POST',
      body: JSON.stringify({ blockType, reason, remarks })
    });
  },

  // Unblock Card (Temporary block unfreeze)
  async unblockCard(cardId) {
    return apiRequest(`/api/v1/cards/${cardId}/unblock`, {
      method: 'POST'
    });
  },

  async activateCard(cardId, { pin } = {}) {
    return apiRequest(`/api/v1/cards/${cardId}/activate`, {
      method: 'POST',
      body: JSON.stringify({ pin })
    });
  },

  async changePin(cardId, { oldPin, newPin } = {}) {
    return apiRequest(`/api/v1/cards/${cardId}/pin`, {
      method: 'POST',
      body: JSON.stringify({ oldPin, newPin })
    });
  },

  // Update Card Controls & Spending Limits (Section 12.3 PUT /api/v1/cards/{id}/controls)
  async updateControls(cardId, controls) {
    return apiRequest(`/api/v1/cards/${cardId}/controls`, {
      method: 'PUT',
      body: JSON.stringify(controls)
    });
  },

  // Pay Credit Card Bill
  async payCard(cardId, { accountId, amount }) {
    return apiRequest(`/api/v1/cards/${cardId}/pay`, {
      method: 'POST',
      body: JSON.stringify({ accountId, amount: Number(amount) })
    });
  }
};
