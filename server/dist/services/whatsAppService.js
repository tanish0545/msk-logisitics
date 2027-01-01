import { config } from '../config/index.js';
import prisma from '../prisma.js';
import { MSK_COMPANY_NAME, MSK_PHONE } from '../constants/company.js';
export class WhatsAppService {
    /**
     * Send WhatsApp notification using Meta Cloud API or Intelligent Mock Provider
     */
    static async sendMessage(params) {
        const { recipientPhone, recipientName, invoiceId, messageType = 'INVOICE_NOTIFICATION', templateName = 'invoice_ready_v1', parameters = {}, customText } = params;
        const normalizedPhone = recipientPhone.replace(/[^0-9]/g, '');
        // 1. If real credentials configured, send via Meta Graph API
        if (!config.whatsapp.isMock && config.whatsapp.accessToken && config.whatsapp.phoneNumberId) {
            try {
                if (invoiceId) {
                    const recentDup = await prisma.whatsAppMessage.findFirst({
                        where: {
                            invoiceId,
                            recipientPhone: normalizedPhone,
                            templateName,
                            status: { in: ['SENT', 'DELIVERED', 'READ'] },
                            sentAt: { gte: new Date(Date.now() - 60_000) },
                        },
                    });
                    if (recentDup) {
                        return {
                            success: false,
                            duplicate: true,
                            messageId: recentDup.id,
                            status: recentDup.status,
                            isMock: false,
                            notice: 'An identical WhatsApp message for this invoice was already sent within the last 60 seconds.',
                        };
                    }
                }
                const bodyPayload = {
                    messaging_product: 'whatsapp',
                    to: normalizedPhone,
                    type: 'template',
                    template: {
                        name: templateName,
                        language: { code: 'en_US' },
                        components: [
                            {
                                type: 'body',
                                parameters: Object.values(parameters).map((val) => ({ type: 'text', text: String(val) })),
                            },
                        ],
                    },
                };
                const res = await fetch(`https://graph.facebook.com/v20.0/${config.whatsapp.phoneNumberId}/messages`, {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${config.whatsapp.accessToken}`,
                        'Content-Type': 'application/json',
                    },
                    body: JSON.stringify(bodyPayload),
                });
                const data = await res.json();
                const messageRecord = await prisma.whatsAppMessage.create({
                    data: {
                        recipientPhone: normalizedPhone,
                        recipientName,
                        invoiceId,
                        messageType,
                        templateName,
                        status: res.ok ? 'SENT' : 'FAILED',
                        payloadJson: JSON.stringify(bodyPayload),
                        responseJson: JSON.stringify(data),
                        externalMessageId: data?.messages?.[0]?.id || null,
                    },
                });
                return {
                    success: res.ok,
                    messageId: messageRecord.id,
                    metaMessageId: data?.messages?.[0]?.id,
                    status: messageRecord.status,
                    isMock: false,
                };
            }
            catch (err) {
                console.error('Meta Cloud API send error:', err);
            }
        }
        // 2. High-fidelity MOCK Provider with realistic response structure & automatic delivery simulation
        const mockWamid = `wamid.HBg${normalizedPhone}FQIAERgS${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
        const messageRecord = await prisma.whatsAppMessage.create({
            data: {
                recipientPhone: normalizedPhone,
                recipientName,
                invoiceId,
                messageType,
                templateName,
                status: 'SANDBOX_SIMULATED',
                payloadJson: JSON.stringify({
                    to: normalizedPhone,
                    templateName,
                    parameters,
                    customText,
                }),
                responseJson: JSON.stringify({
                    messaging_product: 'whatsapp',
                    contacts: [{ input: normalizedPhone, wa_id: normalizedPhone }],
                    messages: [{ id: mockWamid }],
                    mockStatus: 'NOT_SENT_NO_META_CREDENTIALS',
                }),
                externalMessageId: mockWamid,
                sentAt: new Date(),
            },
        });
        return {
            success: true,
            messageId: messageRecord.id,
            metaMessageId: mockWamid,
            status: 'SANDBOX_SIMULATED',
            isMock: true,
            notice: 'Sandbox mode: WhatsApp Business API credentials are not configured, so no live WhatsApp message was sent.',
        };
    }
    /**
     * Test WhatsApp API connection status
     */
    static async testConnection() {
        const isConfigured = !config.whatsapp.isMock && !!config.whatsapp.accessToken && !!config.whatsapp.phoneNumberId;
        if (isConfigured) {
            try {
                const res = await fetch(`https://graph.facebook.com/v20.0/${config.whatsapp.phoneNumberId}`, {
                    headers: {
                        'Authorization': `Bearer ${config.whatsapp.accessToken}`,
                    },
                });
                const data = await res.json();
                return {
                    connected: res.ok,
                    mode: 'LIVE_META_CLOUD_API',
                    details: data,
                };
            }
            catch (e) {
                return {
                    connected: false,
                    mode: 'LIVE_META_CLOUD_API',
                    error: e.message,
                };
            }
        }
        return {
            connected: false,
            mode: 'MOCK_SANDBOX_SIMULATOR',
            details: {
                displayPhoneNumber: MSK_PHONE,
                verifiedName: MSK_COMPANY_NAME,
                status: 'NOT_CONFIGURED_SANDBOX_MODE',
                message: 'Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in backend environment variables to enable live delivery.',
            },
        };
    }
}
