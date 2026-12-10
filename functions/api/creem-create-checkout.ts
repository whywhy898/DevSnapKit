import {
  creemRequest,
  paymentConfig,
  PaymentError,
  paymentFailure,
  paymentResponse,
  requirePaymentStorage,
  type CreemEnv,
} from '../lib/creem';
import { proPricing } from '../../shared/pricing';
import localesConfig from '../../shared/i18n/locales.json';

export const onRequestPost = async ({ request, env }: { request: Request; env: CreemEnv }) => {
  try {
    requirePaymentStorage(env);
    const config = paymentConfig(env);
    const body = await request.json().catch(() => null);
    const locale = body?.locale;
    const successUrl = new URL('/?editor=1&creem_return=1', request.url);
    if (typeof locale === 'string' && locale !== localesConfig.defaultLocale
      && Object.prototype.hasOwnProperty.call(localesConfig.locales, locale)) {
      successUrl.searchParams.set('lang', locale);
    }
    const { response, data } = await creemRequest(env, '/v1/checkouts', {
      method: 'POST',
      body: JSON.stringify({
        product_id: config.productId,
        request_id: crypto.randomUUID(),
        success_url: successUrl.href,
        metadata: {
          referenceId: proPricing.referenceId,
          description: proPricing.description,
          amount: proPricing.amount,
          currency: proPricing.currency,
        },
      }),
    });

    if (!response.ok || typeof data?.id !== 'string' || typeof data?.checkout_url !== 'string') {
      throw new PaymentError('Creem checkout could not be started. Please retry or contact support@devsnapkit.com.');
    }

    return paymentResponse({ id: data.id, checkoutUrl: data.checkout_url });
  } catch (error) {
    return paymentFailure(error);
  }
};

export const onRequestOptions = async () => paymentResponse({}, 200);
